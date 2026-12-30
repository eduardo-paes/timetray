import { beforeEach, describe, expect, it } from 'vitest'
import { ChangedInJiraError, TimesheetService } from './TimesheetService'
import { JiraWorklog, WorklogInput } from '../../infrastructure/jira/JiraClient'
import { WorkSession } from '../../domain/session/WorkSession'
import { Task } from '../../domain/task/Task'
import { Worklog, WorklogLink, buildGrid } from '../../domain/timesheet/Grid'
import { isoToLocalDate } from '../../shared/utils'

const DATE = '2026-12-17'
const RANGE = { from: DATE, to: DATE }
const tasks = [{ id: 't', name: 'Jira Ticket' } as Task]

let sessions: WorkSession[]
let links: WorklogLink[]
let inJira: JiraWorklog[]
let service: TimesheetService
let settings: string

function session(minutes: number, description: string): WorkSession {
  const start = new Date(`${DATE}T10:00:00`)
  return {
    id: description,
    taskId: 't',
    startedAt: start.toISOString(),
    endedAt: new Date(start.getTime() + minutes * 60_000).toISOString(),
    source: 'dashboard',
    createdAt: start.toISOString(),
    description,
  }
}

function logged(id: string, minutes: number, hour = 12): JiraWorklog {
  const startedAt = new Date(`${DATE}T${String(hour).padStart(2, '0')}:00:00`).toISOString()
  return { id, issueKey: 'PROJ-1', startedAt, seconds: minutes * 60, comment: null }
}

const asWorklogs = (list: JiraWorklog[]): Worklog[] =>
  list.map((w) => ({ ...w, date: isoToLocalDate(w.startedAt) }))

async function cell() {
  const data = await service.load(RANGE, tasks, true)
  const grid = buildGrid([DATE], data.worklogs, data.suggestions, data.links, data.summaries)
  return grid.rows.find((r) => r.key === 'PROJ-1')!.cells[DATE]
}

beforeEach(() => {
  sessions = [session(60, 'PROJ-1')]
  settings = JSON.stringify({ ticketProjects: ['PROJ'] })
  links = []
  inJira = []
  let nextId = 1
  service = new TimesheetService(
    { findByDateRange: async () => sessions },
    {
      findByDate: async () => links,
      findByRange: async () => links,
      save: async (w) => {
        links = [...links.filter((l) => l.source !== w.source && l.worklogId !== w.worklogId), w]
      },
    },
    {
      get: async () => settings,
      set: async (_key, value) => {
        settings = value
      },
    },
    {
      getMyWorklogs: async (key) => inJira.filter((w) => w.issueKey === key).map((w) => ({ ...w })),
      getReport: async () => inJira.map((w) => ({ ...w, date: DATE, summary: 'Login' })),
      getIssueSummary: async (key) => (key === 'PROJ-1' ? 'Login' : null),
      addWorklog: async (issueKey: string, input: WorklogInput) => {
        const id = String(nextId++)
        inJira.push({ id, issueKey, ...input })
        return id
      },
      updateWorklog: async (_key: string, id: string, input: WorklogInput) => {
        Object.assign(
          inJira.find((w) => w.id === id)!,
          input,
        )
      },
      deleteWorklog: async (_key: string, id: string) => {
        inJira = inJira.filter((w) => w.id !== id)
      },
    },
  )
})

describe('TimesheetService', () => {
  it('names tickets that only exist in tracked time', async () => {
    const data = await service.load(RANGE, tasks, true)
    expect(data.summaries).toEqual({ 'PROJ-1': 'Login' })
  })

  it('stops offering tracked time once it is sent, even with another value', async () => {
    const before = await cell()
    await service.setCell('PROJ-1', DATE, before.worklogs, 5400, before.pending)

    expect(inJira).toMatchObject([{ seconds: 5400, startedAt: before.pending!.startedAt }])
    const after = await cell()
    expect(after).toMatchObject({ seconds: 5400, pending: null, outdated: null })
  })

  it('offers the new value when the tracked time changes after sending', async () => {
    const first = await cell()
    await service.setCell('PROJ-1', DATE, [], 3600, first.pending)
    sessions = [session(120, 'PROJ-1')]

    const { outdated, worklogs } = await cell()
    expect(outdated?.suggestion.seconds).toBe(7200)
    await service.updateWorklog(
      'PROJ-1',
      DATE,
      worklogs,
      outdated!.worklog.id,
      { ...outdated!.worklog, seconds: 7200 },
      outdated!.suggestion,
    )
    expect(inJira.map((w) => w.seconds)).toEqual([7200])
    expect((await cell()).outdated).toBeNull()
  })

  it('refuses to write over a change made in Jira since loading', async () => {
    const before = await cell()
    inJira.push(logged('x', 15))

    const error = await service
      .setCell('PROJ-1', DATE, before.worklogs, 3600, before.pending)
      .catch((e) => e)
    expect(error).toBeInstanceOf(ChangedInJiraError)
    expect((error as ChangedInJiraError).update.worklogs.map((w) => w.id)).toEqual(['x'])
    expect(inJira).toHaveLength(1)
  })

  it('changes the latest worklog when the day has several', async () => {
    inJira = [logged('a', 60, 9), logged('b', 30, 14)]
    await service.setCell('PROJ-1', DATE, asWorklogs(inJira), 7200, null)
    expect(inJira.map((w) => w.seconds / 60)).toEqual([60, 60])

    await expect(service.setCell('PROJ-1', DATE, asWorklogs(inJira), 1800, null)).rejects.toThrow(
      'one by one',
    )
  })

  it('puts deleted worklogs back, still linked to their tracked time', async () => {
    const before = await cell()
    await service.setCell('PROJ-1', DATE, [], 3600, before.pending)
    const sent = await cell()

    const { removed } = await service.deleteWorklogs(
      'PROJ-1',
      DATE,
      sent.worklogs,
      sent.worklogs.map((w) => w.id),
    )
    expect(inJira).toEqual([])
    expect((await cell()).pending).not.toBeNull()

    await service.restore(removed)
    expect(inJira.map((w) => w.seconds)).toEqual([3600])
    expect((await cell()).pending).toBeNull()
  })

  it('reads only tracked time while Jira is not connected', async () => {
    const data = await service.load(RANGE, tasks, false)
    expect(data).toMatchObject({ isConnected: false, worklogs: [], summaries: {} })
    expect(data.suggestions).toHaveLength(1)
  })

  it('learns the projects of tickets picked for a session', async () => {
    await service.addTicketProjects(['PROJ-2', 'OPS-7', 'OPS-8'], tasks)
    expect((await service.getRules(tasks)).ticketProjects).toEqual(['PROJ', 'OPS'])
  })

  it("saves one task's rule and the general rules without losing the other", async () => {
    await service.setTaskRule('t', { kind: 'issue', issueKey: 'PROJ-9' }, tasks)
    await service.saveGeneralRules({ generalKey: 'OPS-1', ticketProjects: ['PROJ', 'OPS'] }, tasks)
    const rules = await service.getRules(tasks)
    expect(rules.tasks.t).toEqual({ kind: 'issue', issueKey: 'PROJ-9' })
    expect(rules.generalKey).toBe('OPS-1')
    expect(rules.ticketProjects).toEqual(['PROJ', 'OPS'])
  })
})
