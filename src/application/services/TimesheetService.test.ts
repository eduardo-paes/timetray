import { beforeEach, describe, expect, it } from 'vitest'
import { LoggedElsewhereError, TimesheetService } from './TimesheetService'
import { SentWorklog } from '../../infrastructure/persistence/WorklogRepository'
import { JiraWorklog, WorklogInput } from '../../infrastructure/jira/JiraClient'
import { WorkSession } from '../../domain/session/WorkSession'
import { Task } from '../../domain/task/Task'

const DATE = '2026-12-17'
const tasks = [{ id: 't', name: 'Jira Ticket' } as Task]

let sessions: WorkSession[]
let links: SentWorklog[]
let inJira: JiraWorklog[]
let isJiraDown: boolean
let service: TimesheetService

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

async function load() {
  return (await service.loadDay(DATE, tasks, true)).rows
}

beforeEach(() => {
  sessions = [session(60, 'PROJ-1')]
  links = []
  inJira = []
  isJiraDown = false
  let nextId = 1
  service = new TimesheetService(
    { findByDate: async () => sessions },
    {
      findByDate: async () => links,
      save: async (w) => {
        links = [...links.filter((l) => l.source !== w.source), w]
      },
    },
    { get: async () => JSON.stringify({ ticketProjects: ['PROJ'] }), set: async () => {} },
    {
      getMyWorklogs: async (key) => {
        if (isJiraDown) throw new Error('offline')
        return inJira.filter((w) => w.issueKey === key)
      },
      addWorklog: async (issueKey: string, input: WorklogInput) => {
        const id = String(nextId++)
        inJira.push({ id, issueKey, ...input })
        return id
      },
      updateWorklog: async (_key: string, id: string, input: WorklogInput) => {
        Object.assign(inJira.find((w) => w.id === id)!, input)
      },
    },
  )
})

describe('TimesheetService', () => {
  it('recognises a sent row and keeps the time edited by hand', async () => {
    const [row] = await load()
    await service.submit(DATE, { ...row, seconds: 5400, comment: 'pairing' }, false)

    const rows = await load()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ worklogId: '1', seconds: 5400, comment: 'pairing' })
    expect(rows[0].isOutdated).toBe(false)
  })

  it('updates instead of adding when the day is sent again', async () => {
    await service.submit(DATE, (await load())[0], false)
    sessions = [session(120, 'PROJ-1')]

    const [row] = await load()
    expect(row.isOutdated).toBe(true)
    await service.submit(DATE, { ...row, seconds: row.suggestedSeconds }, false)
    expect(inJira.map((w) => w.seconds)).toEqual([7200])
  })

  it('does not duplicate a sent row that was loaded while Jira was unreachable', async () => {
    await service.submit(DATE, (await load())[0], false)
    isJiraDown = true
    const [row] = await load()
    expect(row).toMatchObject({ worklogId: null, error: 'offline' })

    isJiraDown = false
    await service.submit(DATE, row, false)
    expect(inJira).toHaveLength(1)
    await expect(service.submit(DATE, { ...row, issueKey: 'PROJ-2' }, false)).rejects.toThrow(
      'PROJ-1',
    )
    expect(inJira).toHaveLength(1)
  })

  it('refuses to add to time logged elsewhere until told to', async () => {
    inJira = [
      {
        id: 'x',
        issueKey: 'PROJ-1',
        startedAt: `${DATE}T12:00:00.000Z`,
        seconds: 900,
        comment: null,
      },
    ]
    const [row] = await load()
    expect(row.loggedElsewhere).toBe(900)
    await expect(service.submit(DATE, row, false)).rejects.toBeInstanceOf(LoggedElsewhereError)
    await service.submit(DATE, row, true)
    expect(inJira).toHaveLength(2)
  })

  it('keeps a row sent to another ticket on that ticket', async () => {
    const [row] = await load()
    await service.submit(DATE, { ...row, issueKey: 'PROJ-9' }, false)
    expect((await load()).map((r) => [r.issueKey, r.worklogId])).toEqual([['PROJ-9', '1']])
  })

  it('offers the row again when its worklog was deleted in Jira', async () => {
    await service.submit(DATE, (await load())[0], false)
    inJira = []
    const [row] = await load()
    expect(row).toMatchObject({ issueKey: 'PROJ-1', worklogId: null })
    await service.submit(DATE, row, false)
    expect(links).toHaveLength(1)
  })

  it('still shows a manually added row after reloading', async () => {
    await service.submit(DATE, { ...service.newRow(DATE), issueKey: 'PROJ-7' }, false)
    expect((await load()).map((r) => r.issueKey)).toEqual(['PROJ-1', 'PROJ-7'])
  })
})
