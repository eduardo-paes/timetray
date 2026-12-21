import { SessionRepository } from '../../infrastructure/persistence/SessionRepository'
import { SentWorklog, WorklogRepository } from '../../infrastructure/persistence/WorklogRepository'
import { SettingsRepository } from '../../infrastructure/persistence/SettingsRepository'
import { JiraClient, JiraWorklog, mapConcurrently } from '../../infrastructure/jira/JiraClient'
import { Task } from '../../domain/task/Task'
import { TimesheetRules, buildTimesheet, parseRules } from '../../domain/timesheet/Timesheet'
import { ReportIdentity } from '../../domain/timesheet/Report'
import { generateId } from '../../shared/utils'

const RULES_KEY = 'jiraRules'
const PERSON_KEY = 'reportPerson'
const PROJECT_KEY = 'reportProject'

export interface TimesheetRow {
  /** Where the row came from; stable across reloads, so a sent row is recognised again. */
  source: string
  /** Task name of time that still needs a ticket. */
  label: string | null
  issueKey: string
  startedAt: string
  seconds: number
  comment: string | null
  suggestedSeconds: number
  worklogId: string | null
  /** The tracked time changed after the row was sent. */
  isOutdated: boolean
  /** Time on this ticket and day that TimeTray did not send. */
  loggedElsewhere: number
  error: string | null
}

export interface TimesheetDay {
  rows: TimesheetRow[]
  hasRunning: boolean
}

export class LoggedElsewhereError extends Error {
  constructor(readonly seconds: number) {
    super('Already logged in Jira outside TimeTray')
  }
}

function sumSeconds(worklogs: JiraWorklog[]): number {
  return worklogs.reduce((sum, w) => sum + w.seconds, 0)
}

export class TimesheetService {
  constructor(
    private sessionRepo: Pick<SessionRepository, 'findByDate'>,
    private worklogRepo: Pick<WorklogRepository, 'findByDate' | 'save'>,
    private settingsRepo: Pick<SettingsRepository, 'get' | 'set'>,
    private jira: Pick<JiraClient, 'getMyWorklogs' | 'addWorklog' | 'updateWorklog'>,
  ) {}

  async getRules(tasks: Task[]): Promise<TimesheetRules> {
    return parseRules(await this.settingsRepo.get(RULES_KEY), tasks)
  }

  async saveRules(rules: TimesheetRules): Promise<void> {
    await this.settingsRepo.set(RULES_KEY, JSON.stringify(rules))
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

  newRow(date: string): TimesheetRow {
    return {
      source: `manual:${generateId()}`,
      label: null,
      issueKey: '',
      startedAt: new Date(`${date}T09:00:00`).toISOString(),
      seconds: 15 * 60,
      comment: null,
      suggestedSeconds: 0,
      worklogId: null,
      isOutdated: false,
      loggedElsewhere: 0,
      error: null,
    }
  }

  async loadDay(date: string, tasks: Task[], isConnected: boolean): Promise<TimesheetDay> {
    const [sessions, rules, sent] = await Promise.all([
      this.sessionRepo.findByDate(date),
      this.getRules(tasks),
      this.worklogRepo.findByDate(date),
    ])
    const { entries, unassigned, hasRunning } = buildTimesheet(sessions, tasks, rules)

    const suggested: TimesheetRow[] = [
      ...entries.map((e) => ({
        ...this.newRow(date),
        source: `ticket:${e.issueKey}`,
        issueKey: e.issueKey,
        startedAt: e.startedAt,
        seconds: e.seconds,
        suggestedSeconds: e.seconds,
      })),
      ...unassigned.map((u) => ({
        ...this.newRow(date),
        source: `task:${u.label}`,
        label: u.label,
        startedAt: u.startedAt,
        seconds: u.seconds,
        suggestedSeconds: u.seconds,
      })),
    ]
    if (!isConnected) return { rows: suggested, hasRunning }

    const keys = [...suggested.map((r) => r.issueKey), ...sent.map((s) => s.issueKey)]
    const inJira = await this.loadWorklogs(date, [...new Set(keys.filter(Boolean))])
    const sentIds = new Set(sent.map((s) => s.worklogId))

    const rows = suggested.map((row) =>
      this.applySent(row, sent.find((s) => s.source === row.source) ?? null, inJira),
    )
    const suggestedSources = new Set(suggested.map((r) => r.source))
    for (const s of sent) {
      if (suggestedSources.has(s.source)) continue
      const row = this.applySent({ ...this.newRow(date), source: s.source }, s, inJira)
      if (row.worklogId) rows.push(row)
    }

    return {
      rows: rows.map((row) => {
        const found = inJira.get(row.issueKey)
        if (!found) return row
        return {
          ...row,
          error: found.error,
          loggedElsewhere: sumSeconds(found.worklogs.filter((w) => !sentIds.has(w.id))),
        }
      }),
      hasRunning,
    }
  }

  /** Creates or updates the worklog. Reads Jira first so the same time is never logged twice. */
  async submit(date: string, row: TimesheetRow, allowExtra: boolean): Promise<string> {
    const [existing, sent] = await Promise.all([
      this.jira.getMyWorklogs(row.issueKey, date, date),
      this.worklogRepo.findByDate(date),
    ])
    const input = { startedAt: row.startedAt, seconds: row.seconds, comment: row.comment }
    // The saved link decides, not the row: the row looks new when Jira could not be read on load
    const link = sent.find((s) => s.source === row.source)
    if (link && link.issueKey !== row.issueKey) {
      const previous = await this.jira.getMyWorklogs(link.issueKey, date, date)
      if (previous.some((w) => w.id === link.worklogId)) {
        throw new Error(`Already sent to ${link.issueKey}. Reload the day to edit it.`)
      }
    }

    let worklogId: string
    if (link && existing.some((w) => w.id === link.worklogId)) {
      worklogId = link.worklogId
      await this.jira.updateWorklog(row.issueKey, worklogId, input)
    } else {
      const sentIds = new Set(sent.map((s) => s.worklogId))
      const elsewhere = sumSeconds(existing.filter((w) => !sentIds.has(w.id)))
      if (elsewhere > 0 && !allowExtra) throw new LoggedElsewhereError(elsewhere)
      worklogId = await this.jira.addWorklog(row.issueKey, input)
    }

    await this.worklogRepo.save({
      worklogId,
      date,
      source: row.source,
      issueKey: row.issueKey,
      suggestedSeconds: row.suggestedSeconds,
    })
    return worklogId
  }

  private applySent(
    row: TimesheetRow,
    sent: SentWorklog | null,
    inJira: Map<string, { worklogs: JiraWorklog[]; error: string | null }>,
  ): TimesheetRow {
    if (!sent) return row
    const worklog = inJira.get(sent.issueKey)?.worklogs.find((w) => w.id === sent.worklogId)
    if (!worklog) return row
    return {
      ...row,
      issueKey: sent.issueKey,
      worklogId: worklog.id,
      startedAt: worklog.startedAt,
      seconds: worklog.seconds,
      comment: worklog.comment,
      isOutdated: row.suggestedSeconds !== sent.suggestedSeconds,
    }
  }

  private async loadWorklogs(date: string, keys: string[]) {
    const loaded = await mapConcurrently(keys, async (key) => {
      try {
        const worklogs = await this.jira.getMyWorklogs(key, date, date)
        return [key, { worklogs, error: null as string | null }] as const
      } catch (e) {
        // One bad ticket must not hide the rest of the day
        const error = e instanceof Error ? e.message : String(e)
        return [key, { worklogs: [] as JiraWorklog[], error }] as const
      }
    })
    return new Map(loaded)
  }
}
