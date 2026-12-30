import { SessionRepository } from '../../infrastructure/persistence/SessionRepository'
import { WorklogRepository } from '../../infrastructure/persistence/WorklogRepository'
import { SettingsRepository } from '../../infrastructure/persistence/SettingsRepository'
import {
  JiraClient,
  JiraWorklog,
  ReportedWorklog,
  WorklogInput,
  mapConcurrently,
} from '../../infrastructure/jira/JiraClient'
import { Task } from '../../domain/task/Task'
import { WorkSession } from '../../domain/session/WorkSession'
import { DateRange } from '../../domain/balance/Period'
import { TaskRule, TimesheetRules, parseRules } from '../../domain/timesheet/Timesheet'
import { ReportIdentity } from '../../domain/timesheet/Report'
import { Suggestion, Worklog, WorklogLink, buildSuggestions } from '../../domain/timesheet/Grid'
import { projectOf } from '../../domain/session/SessionNote'
import { isoToLocalDate } from '../../shared/utils'

const RULES_KEY = 'jiraRules'
const PERSON_KEY = 'reportPerson'
const PROJECT_KEY = 'reportProject'
const MIN_WORKLOG_SECONDS = 60

export interface TrackedTime {
  sessions: WorkSession[]
  suggestions: Suggestion[]
  links: WorklogLink[]
  hasRunning: boolean
}

export interface TimesheetData extends TrackedTime {
  isConnected: boolean
  worklogs: Worklog[]
  summaries: Record<string, string>
}

/** The worklogs of one ticket and day as Jira has them now. */
export interface CellUpdate {
  issueKey: string
  date: string
  worklogs: Worklog[]
  links: WorklogLink[]
}

/** What a deletion took away, to put it back. */
export interface Removed {
  issueKey: string
  date: string
  worklogs: Worklog[]
  links: WorklogLink[]
}

export class ChangedInJiraError extends Error {
  constructor(readonly update: CellUpdate) {
    super('Changed in Jira since it was loaded. Check the new value and try again.')
  }
}

function toWorklog({ id, issueKey, startedAt, seconds, comment }: JiraWorklog): Worklog {
  return { id, issueKey, date: isoToLocalDate(startedAt), startedAt, seconds, comment }
}

function fingerprint(worklogs: JiraWorklog[]): string {
  return worklogs
    .map((w) => [w.id, w.seconds, w.startedAt, w.comment ?? ''].join('\u0000'))
    .sort()
    .join('\u0001')
}

function inputOf(w: JiraWorklog): WorklogInput {
  return { startedAt: w.startedAt, seconds: w.seconds, comment: w.comment }
}

export function defaultStart(date: string): string {
  return new Date(`${date}T09:00:00`).toISOString()
}

export class TimesheetService {
  constructor(
    private sessionRepo: Pick<SessionRepository, 'findByDateRange'>,
    private worklogRepo: Pick<WorklogRepository, 'findByDate' | 'findByRange' | 'save'>,
    private settingsRepo: Pick<SettingsRepository, 'get' | 'set'>,
    private jira: Pick<
      JiraClient,
      | 'getMyWorklogs'
      | 'getReport'
      | 'getIssueSummary'
      | 'cachedTitle'
      | 'addWorklog'
      | 'updateWorklog'
      | 'deleteWorklog'
    >,
  ) {}

  async getRules(tasks: Task[]): Promise<TimesheetRules> {
    return parseRules(await this.settingsRepo.get(RULES_KEY), tasks)
  }

  async saveRules(rules: TimesheetRules): Promise<void> {
    await this.settingsRepo.set(RULES_KEY, JSON.stringify(rules))
  }

  /** Saves one task's rule over the latest rules, so edits made elsewhere are kept. */
  async setTaskRule(taskId: string, rule: TaskRule, tasks: Task[]): Promise<void> {
    const rules = await this.getRules(tasks)
    const keys = rule.kind === 'issue' ? [rule.issueKey] : []
    await this.saveRules(learn({ ...rules, tasks: { ...rules.tasks, [taskId]: rule } }, keys))
  }

  /** The ticket shared by every task set to the general ticket. */
  async setGeneralKey(generalKey: string, tasks: Task[]): Promise<void> {
    const rules = await this.getRules(tasks)
    await this.saveRules(learn({ ...rules, generalKey }, generalKey ? [generalKey] : []))
  }

  /** Teaches the timesheet the projects of tickets picked for a session, so it finds them. */
  async addTicketProjects(issueKeys: string[], tasks: Task[]): Promise<void> {
    const rules = await this.getRules(tasks)
    const learned = learn(rules, issueKeys)
    if (learned !== rules) await this.saveRules(learned)
  }

  async getReportIdentity(): Promise<ReportIdentity> {
    const [person, project] = await Promise.all([
      this.settingsRepo.get(PERSON_KEY),
      this.settingsRepo.get(PROJECT_KEY),
    ])
    return { person: person ?? '', project: project ?? '' }
  }

  async saveReportIdentity({ person, project }: ReportIdentity): Promise<void> {
    await this.settingsRepo.set(PERSON_KEY, person.trim())
    await this.settingsRepo.set(PROJECT_KEY, project.trim())
  }

  async loadTracked({ from, to }: DateRange, tasks: Task[]): Promise<TrackedTime> {
    const [sessions, rules, links] = await Promise.all([
      this.sessionRepo.findByDateRange(from, to),
      this.getRules(tasks),
      this.worklogRepo.findByRange(from, to),
    ])
    return {
      sessions,
      suggestions: buildSuggestions(sessions, tasks, rules),
      links,
      hasRunning: sessions.some((s) => !s.endedAt),
    }
  }

  async load(
    range: DateRange,
    tasks: Task[],
    isConnected: boolean,
    reportedNow?: ReportedWorklog[],
  ): Promise<TimesheetData> {
    const tracked = await this.loadTracked(range, tasks)
    if (!isConnected) return { ...tracked, isConnected, worklogs: [], summaries: {} }

    const reported = reportedNow ?? (await this.jira.getReport(range.from, range.to))
    const summaries: Record<string, string> = {}
    for (const w of reported) summaries[w.issueKey] = w.summary
    const missing = new Set<string>()
    for (const s of tracked.suggestions) {
      if (!s.issueKey || s.issueKey in summaries) continue
      const known = this.jira.cachedTitle(s.issueKey)
      if (known) summaries[s.issueKey] = known
      else missing.add(s.issueKey)
    }
    const found = await mapConcurrently([...missing], async (key) => {
      // A wrong key in a session description must not hide the rest of the period
      const summary = await this.jira.getIssueSummary(key).catch(() => null)
      return [key, summary] as const
    })
    for (const [key, summary] of found) if (summary) summaries[key] = summary

    return { ...tracked, isConnected, worklogs: reported.map(toWorklog), summaries }
  }

  getIssueSummary(issueKey: string): Promise<string | null> {
    return this.jira.getIssueSummary(issueKey)
  }

  async getCell(issueKey: string, date: string): Promise<CellUpdate> {
    return this.toUpdate(issueKey, date, await this.jira.getMyWorklogs(issueKey, date, date))
  }

  /** Sets the day's total on a ticket. With several worklogs, the latest takes the difference. */
  async setCell(
    issueKey: string,
    date: string,
    expected: Worklog[],
    seconds: number,
    ack: Suggestion | null,
  ): Promise<CellUpdate> {
    if (seconds < MIN_WORKLOG_SECONDS) throw new Error('Use at least one minute')
    const current = await this.verify(issueKey, date, expected)
    let targetId: string
    if (current.length === 0) {
      const startedAt = ack?.startedAt ?? defaultStart(date)
      targetId = await this.jira.addWorklog(issueKey, { startedAt, seconds, comment: null })
    } else {
      const latest = current.reduce((a, b) => (b.startedAt > a.startedAt ? b : a))
      const total = current.reduce((sum, w) => sum + w.seconds, 0)
      const next = latest.seconds + seconds - total
      if (next < MIN_WORKLOG_SECONDS) {
        throw new Error('This day has several worklogs here. Change them one by one in Day view.')
      }
      if (next !== latest.seconds) {
        await this.jira.updateWorklog(issueKey, latest.id, { ...inputOf(latest), seconds: next })
      }
      targetId = latest.id
    }
    await this.acknowledge(ack, issueKey, date, current, targetId)
    return this.getCell(issueKey, date)
  }

  async addWorklog(
    issueKey: string,
    date: string,
    expected: Worklog[],
    input: WorklogInput,
    ack: Suggestion | null,
  ): Promise<CellUpdate> {
    const current = await this.verify(issueKey, date, expected)
    const id = await this.jira.addWorklog(issueKey, input)
    await this.acknowledge(ack, issueKey, date, current, id)
    return this.getCell(issueKey, date)
  }

  async updateWorklog(
    issueKey: string,
    date: string,
    expected: Worklog[],
    worklogId: string,
    input: WorklogInput,
    ack: Suggestion | null,
  ): Promise<CellUpdate> {
    const current = await this.verify(issueKey, date, expected)
    await this.jira.updateWorklog(issueKey, worklogId, input)
    await this.acknowledge(ack, issueKey, date, current, worklogId)
    return this.getCell(issueKey, date)
  }

  async deleteWorklogs(
    issueKey: string,
    date: string,
    expected: Worklog[],
    ids: string[],
  ): Promise<{ update: CellUpdate; removed: Removed }> {
    const current = await this.verify(issueKey, date, expected)
    const links = (await this.worklogRepo.findByDate(date)).filter((l) => ids.includes(l.worklogId))
    const worklogs = current.filter((w) => ids.includes(w.id))
    for (const w of worklogs) await this.jira.deleteWorklog(issueKey, w.id)
    return {
      update: await this.getCell(issueKey, date),
      removed: { issueKey, date, worklogs: worklogs.map(toWorklog), links },
    }
  }

  /** Logs deleted worklogs again, still linked to the tracked time they came from. */
  async restore({ issueKey, date, worklogs, links }: Removed): Promise<CellUpdate> {
    for (const w of worklogs) {
      const id = await this.jira.addWorklog(issueKey, inputOf(w))
      for (const l of links.filter((l) => l.worklogId === w.id)) {
        await this.worklogRepo.save({ ...l, worklogId: id })
      }
    }
    return this.getCell(issueKey, date)
  }

  /** Jira is the source of truth: refuse to write over a change made since the table loaded. */
  private async verify(issueKey: string, date: string, expected: Worklog[]) {
    const current = await this.jira.getMyWorklogs(issueKey, date, date)
    if (fingerprint(current) !== fingerprint(expected)) {
      throw new ChangedInJiraError(await this.toUpdate(issueKey, date, current))
    }
    return current
  }

  /** Marks the tracked time as sent, so it is no longer offered. */
  private async acknowledge(
    ack: Suggestion | null,
    issueKey: string,
    date: string,
    current: JiraWorklog[],
    targetId: string,
  ) {
    if (!ack) return
    const link = (await this.worklogRepo.findByDate(date)).find((l) => l.source === ack.source)
    const worklogId =
      link && current.some((w) => w.id === link.worklogId) ? link.worklogId : targetId
    await this.worklogRepo.save({
      worklogId,
      date,
      source: ack.source,
      issueKey,
      suggestedSeconds: ack.seconds,
    })
  }

  private async toUpdate(issueKey: string, date: string, worklogs: JiraWorklog[]) {
    const links = await this.worklogRepo.findByDate(date)
    return { issueKey, date, worklogs: worklogs.map(toWorklog), links }
  }
}

// Keys are only recognised in session notes for known projects, so "UTF-8" is never a ticket.
// Every ticket picked anywhere in the app teaches its project.
function learn(rules: TimesheetRules, issueKeys: string[]): TimesheetRules {
  const missing = [...new Set(issueKeys.map(projectOf))].filter(
    (p) => p && !rules.ticketProjects.includes(p),
  )
  if (missing.length === 0) return rules
  return { ...rules, ticketProjects: [...rules.ticketProjects, ...missing] }
}
