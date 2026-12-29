import { WorkSession, elapsedSeconds } from '../session/WorkSession'
import { Task } from '../task/Task'
import { isoToLocalDate } from '../../shared/utils'
import { TimesheetRules, buildTimesheet } from './Timesheet'

const LONG_SESSION_SECONDS = 8 * 3600

export interface Worklog {
  id: string
  issueKey: string
  date: string
  startedAt: string
  seconds: number
  comment: string | null
}

/** Links a worklog in Jira to the tracked time it was sent from. */
export interface WorklogLink {
  worklogId: string
  date: string
  source: string
  issueKey: string
  suggestedSeconds: number
}

/** Tracked time of one day, ready to become a worklog. */
export interface Suggestion {
  date: string
  /** `ticket:KEY` or `task:label`; stable across reloads, so sent time is recognised again. */
  source: string
  /** Null while the time still needs a ticket. */
  issueKey: string | null
  label: string | null
  seconds: number
  startedAt: string
}

export interface GridCell {
  worklogs: Worklog[]
  seconds: number
  /** Tracked time not in Jira yet. */
  pending: Suggestion | null
  /** Sent from tracked time that changed since. */
  outdated: { suggestion: Suggestion; worklog: Worklog } | null
  /** Tracked on a ticket that already had time logged outside TimeTray, so never offered. */
  trackedElsewhere: number
}

export interface GridRow {
  key: string
  issueKey: string | null
  label: string | null
  summary: string
  cells: Record<string, GridCell>
  seconds: number
}

export interface Grid {
  rows: GridRow[]
  daySeconds: Record<string, number>
  dayPending: Record<string, number>
  seconds: number
  pendingSeconds: number
  /** Cells with tracked time waiting to be sent. */
  pendingCount: number
}

export function taskRowKey(label: string): string {
  return `task:${label}`
}

export function emptyCell(): GridCell {
  return { worklogs: [], seconds: 0, pending: null, outdated: null, trackedElsewhere: 0 }
}

export function isWaiting(cell: GridCell): boolean {
  return cell.pending !== null || cell.outdated !== null
}

/** Tracked seconds missing from Jira: the whole suggestion, or what grew since it was sent. */
export function waitingSeconds(cell: GridCell): number {
  if (cell.outdated) {
    return Math.max(0, cell.outdated.suggestion.seconds - cell.outdated.worklog.seconds)
  }
  return cell.pending?.seconds ?? 0
}

export function buildSuggestions(
  sessions: WorkSession[],
  tasks: Task[],
  rules: TimesheetRules,
): Suggestion[] {
  const byDate = new Map<string, WorkSession[]>()
  for (const s of sessions) {
    const date = isoToLocalDate(s.startedAt)
    byDate.set(date, [...(byDate.get(date) ?? []), s])
  }
  return [...byDate].flatMap(([date, daySessions]) => {
    const { entries, unassigned } = buildTimesheet(daySessions, tasks, rules)
    return [
      ...entries.map((e) => ({
        date,
        source: `ticket:${e.issueKey}`,
        issueKey: e.issueKey,
        label: null,
        seconds: e.seconds,
        startedAt: e.startedAt,
      })),
      ...unassigned.map((u) => ({
        date,
        source: taskRowKey(u.label),
        issueKey: null,
        label: u.label,
        seconds: u.seconds,
        startedAt: u.startedAt,
      })),
    ]
  })
}

/** Sessions so long that the timer was probably left running. */
export function longSessions(sessions: WorkSession[]): WorkSession[] {
  return sessions.filter((s) => s.endedAt && elapsedSeconds(s) > LONG_SESSION_SECONDS)
}

/**
 * One row per ticket and one per task whose time still needs a ticket. Rows listed in `keep`
 * stay, in that order, even when empty, so the table does not jump while it is being edited.
 */
export function buildGrid(
  dates: string[],
  worklogs: Worklog[],
  suggestions: Suggestion[],
  links: WorklogLink[],
  summaries: Record<string, string>,
  keep: string[] = [],
): Grid {
  const inRange = new Set(dates)
  const byId = new Map(worklogs.map((w) => [w.id, w]))
  const linkedIds = new Set(links.filter((l) => byId.has(l.worklogId)).map((l) => l.worklogId))
  const rows = new Map<string, GridRow>()

  function cell(key: string, issueKey: string | null, label: string | null, date: string) {
    let row = rows.get(key)
    if (!row) {
      const cells = Object.fromEntries(dates.map((d) => [d, emptyCell()]))
      row = {
        key,
        issueKey,
        label,
        summary: issueKey ? (summaries[issueKey] ?? '') : '',
        cells,
        seconds: 0,
      }
      rows.set(key, row)
    }
    return row.cells[date]
  }

  for (const w of worklogs) {
    if (!inRange.has(w.date)) continue
    const c = cell(w.issueKey, w.issueKey, null, w.date)
    c.worklogs.push(w)
    c.seconds += w.seconds
  }
  for (const key of keep) {
    if (!key.startsWith('task:')) cell(key, key, null, dates[0])
  }

  for (const s of suggestions) {
    if (!inRange.has(s.date)) continue
    const link = links.find(
      (l) => l.date === s.date && l.source === s.source && byId.has(l.worklogId),
    )
    if (link) {
      const worklog = byId.get(link.worklogId)!
      if (link.suggestedSeconds !== s.seconds && inRange.has(worklog.date)) {
        cell(worklog.issueKey, worklog.issueKey, null, worklog.date).outdated = {
          suggestion: s,
          worklog,
        }
      }
      continue
    }
    if (!s.issueKey) {
      cell(taskRowKey(s.label!), null, s.label, s.date).pending = s
      continue
    }
    const c = cell(s.issueKey, s.issueKey, null, s.date)
    if (c.worklogs.some((w) => !linkedIds.has(w.id))) c.trackedElsewhere += s.seconds
    else c.pending = s
  }

  const daySeconds = Object.fromEntries(dates.map((d) => [d, 0]))
  const dayPending = Object.fromEntries(dates.map((d) => [d, 0]))
  let pendingCount = 0
  for (const row of rows.values()) {
    for (const date of dates) {
      const c = row.cells[date]
      c.worklogs.sort((a, b) => a.startedAt.localeCompare(b.startedAt))
      row.seconds += c.seconds
      daySeconds[date] += c.seconds
      dayPending[date] += waitingSeconds(c)
      if (isWaiting(c)) pendingCount++
    }
  }

  const position = new Map(keep.map((key, i) => [key, i]))
  const weight = (row: GridRow) =>
    row.seconds + Object.values(row.cells).reduce((sum, c) => sum + waitingSeconds(c), 0)
  const sorted = [...rows.values()].sort((a, b) => {
    const pa = position.get(a.key) ?? Infinity
    const pb = position.get(b.key) ?? Infinity
    if (pa !== pb) return pa - pb
    const ta = a.issueKey ? 0 : 1
    const tb = b.issueKey ? 0 : 1
    return ta - tb || weight(b) - weight(a) || a.key.localeCompare(b.key)
  })

  return {
    rows: sorted,
    daySeconds,
    dayPending,
    seconds: Object.values(daySeconds).reduce((a, b) => a + b, 0),
    pendingSeconds: Object.values(dayPending).reduce((a, b) => a + b, 0),
    pendingCount,
  }
}
