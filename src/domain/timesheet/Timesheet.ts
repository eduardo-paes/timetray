import { Task } from '../task/Task'
import { WorkSession, elapsedSeconds } from '../session/WorkSession'

const QUARTER = 15 * 60

export type TaskRule =
  | { kind: 'general' }
  | { kind: 'issue'; issueKey: string }
  | { kind: 'ask' }
  | { kind: 'skip' }

export interface TimesheetRules {
  /** Empty until set: time without a destination then asks for a ticket. */
  generalKey: string
  /** Projects whose keys are recognised in descriptions. */
  ticketProjects: string[]
  /** By task id. Tasks not listed go to the general ticket. */
  tasks: Record<string, TaskRule>
}

export interface TimesheetEntry {
  issueKey: string
  rawSeconds: number
  seconds: number
  startedAt: string
}

export interface UnassignedTime {
  label: string
  rawSeconds: number
  seconds: number
  startedAt: string
}

export interface Timesheet {
  entries: TimesheetEntry[]
  unassigned: UnassignedTime[]
  hasRunning: boolean
}

const DEFAULT_TASK_RULES: Record<string, TaskRule> = {
  break: { kind: 'skip' },
  'jira ticket': { kind: 'ask' },
}

export function defaultRules(tasks: Task[]): TimesheetRules {
  return {
    generalKey: '',
    ticketProjects: [],
    tasks: Object.fromEntries(
      tasks.map((t) => [
        t.id,
        DEFAULT_TASK_RULES[t.name.trim().toLowerCase()] ?? { kind: 'general' },
      ]),
    ),
  }
}

export function parseRules(json: string | undefined, tasks: Task[]): TimesheetRules {
  const defaults = defaultRules(tasks)
  if (!json) return defaults
  try {
    const saved = JSON.parse(json) as Partial<TimesheetRules> | null
    return { ...defaults, ...saved, tasks: { ...defaults.tasks, ...saved?.tasks } }
  } catch {
    return defaults
  }
}

export function normalizeIssueKey(input: string): string | null {
  const key = input.trim().toUpperCase()
  return /^[A-Z][A-Z0-9_]*-\d+$/.test(key) ? key : null
}

export function parseProjects(input: string): string[] {
  const names = input.toUpperCase().split(/[\s,]+/)
  return [...new Set(names.filter((name) => /^[A-Z][A-Z0-9_]*$/.test(name)))]
}

export function roundToQuarter(seconds: number): number {
  return Math.max(QUARTER, Math.round(seconds / QUARTER) * QUARTER)
}

export function ticketKeys(description: string | null, projects: string[]): string[] {
  if (!description || projects.length === 0) return []
  const pattern = new RegExp(`\\b(?:${projects.join('|')})-\\d+\\b`, 'gi')
  return [...new Set((description.match(pattern) ?? []).map((k) => k.toUpperCase()))]
}

export function buildTimesheet(
  sessions: WorkSession[],
  tasks: Task[],
  rules: TimesheetRules,
): Timesheet {
  const taskNames = new Map(tasks.map((t) => [t.id, t.name]))
  const entries = new Map<string, { rawSeconds: number; startedAt: string }>()
  const unassigned = new Map<string, { rawSeconds: number; startedAt: string }>()

  function log(issueKey: string, rawSeconds: number, startedAt: string) {
    const entry = entries.get(issueKey) ?? { rawSeconds: 0, startedAt }
    entry.rawSeconds += rawSeconds
    if (startedAt < entry.startedAt) entry.startedAt = startedAt
    entries.set(issueKey, entry)
  }

  function ask(s: WorkSession, rawSeconds: number) {
    const label = [taskNames.get(s.taskId) ?? 'Unknown', s.description?.trim()]
      .filter(Boolean)
      .join(': ')
    const prev = unassigned.get(label) ?? { rawSeconds: 0, startedAt: s.startedAt }
    unassigned.set(label, { ...prev, rawSeconds: prev.rawSeconds + rawSeconds })
  }

  for (const s of sessions) {
    if (!s.endedAt) continue
    const seconds = elapsedSeconds(s)
    const rule = rules.tasks[s.taskId] ?? { kind: 'general' }
    if (seconds <= 0 || rule.kind === 'skip') continue

    const keys = ticketKeys(s.description, rules.ticketProjects)
    for (const key of keys) log(key, seconds / keys.length, s.startedAt)
    if (keys.length > 0) continue

    const target = rule.kind === 'issue' ? rule.issueKey : rules.generalKey
    if (rule.kind === 'ask' || !target) ask(s, seconds)
    else log(target, seconds, s.startedAt)
  }

  return {
    entries: [...entries]
      .map(([issueKey, e]) => ({
        issueKey,
        rawSeconds: Math.round(e.rawSeconds),
        seconds: roundToQuarter(e.rawSeconds),
        startedAt: e.startedAt,
      }))
      .sort((a, b) => b.seconds - a.seconds || a.issueKey.localeCompare(b.issueKey)),
    unassigned: [...unassigned].map(([label, u]) => ({
      label,
      ...u,
      seconds: roundToQuarter(u.rawSeconds),
    })),
    hasRunning: sessions.some((s) => !s.endedAt),
  }
}
