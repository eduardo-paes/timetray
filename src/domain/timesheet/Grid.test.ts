import { describe, expect, it } from 'vitest'
import { Task } from '../task/Task'
import { WorkSession } from '../session/WorkSession'
import { Suggestion, Worklog, WorklogLink, buildGrid, buildSuggestions, longSessions } from './Grid'

const DAYS = ['2026-12-21', '2026-12-22']

function worklog(id: string, issueKey: string, seconds: number, date = DAYS[0]): Worklog {
  return { id, issueKey, date, startedAt: `${date}T12:00:00.000Z`, seconds, comment: null }
}

function suggestion(source: string, seconds: number, date = DAYS[0]): Suggestion {
  const issueKey = source.startsWith('ticket:') ? source.slice(7) : null
  return {
    date,
    source,
    issueKey,
    label: issueKey ? null : source.slice(5),
    seconds,
    startedAt: `${date}T12:00:00.000Z`,
  }
}

function link(worklogId: string, source: string, suggestedSeconds: number): WorklogLink {
  return { worklogId, date: DAYS[0], source, issueKey: source.slice(7), suggestedSeconds }
}

function session(start: string, hours: number, description: string): WorkSession {
  return {
    id: start,
    taskId: 't',
    startedAt: new Date(start).toISOString(),
    endedAt: new Date(new Date(start).getTime() + hours * 3_600_000).toISOString(),
    source: 'dashboard',
    createdAt: start,
    description,
  }
}

describe('buildSuggestions', () => {
  it('builds the suggestions of each day apart', () => {
    const tasks = [{ id: 't', name: 'Jira Ticket' } as Task]
    const rules = { generalKey: '', ticketProjects: ['PROJ'], tasks: {} }
    const found = buildSuggestions(
      [session('2026-12-21T10:00', 1, 'PROJ-1'), session('2026-12-22T10:00', 2, 'PROJ-1')],
      tasks,
      rules,
    )
    expect(found.map((s) => [s.date, s.source, s.seconds / 3600])).toEqual([
      ['2026-12-21', 'ticket:PROJ-1', 1],
      ['2026-12-22', 'ticket:PROJ-1', 2],
    ])
  })
})

describe('buildGrid', () => {
  it('offers tracked time that is not in Jira yet', () => {
    const grid = buildGrid(DAYS, [], [suggestion('ticket:PROJ-1', 3600)], [], { 'PROJ-1': 'Login' })
    const [row] = grid.rows
    expect(row).toMatchObject({ key: 'PROJ-1', summary: 'Login', seconds: 0 })
    expect(row.cells[DAYS[0]].pending?.seconds).toBe(3600)
    expect(grid).toMatchObject({ pendingSeconds: 3600, pendingCount: 1 })
  })

  it('never offers time on a ticket that has time logged outside TimeTray', () => {
    const grid = buildGrid(
      DAYS,
      [worklog('x', 'PROJ-1', 900)],
      [suggestion('ticket:PROJ-1', 3600)],
      [],
      {},
    )
    const cell = grid.rows[0].cells[DAYS[0]]
    expect(cell).toMatchObject({ seconds: 900, pending: null, trackedElsewhere: 3600 })
  })

  it('still offers time on a ticket whose worklogs came from other tracked time', () => {
    const grid = buildGrid(
      DAYS,
      [worklog('1', 'PROJ-1', 900)],
      [suggestion('ticket:PROJ-1', 3600), suggestion('task:Meeting', 900)],
      [link('1', 'task:Meeting', 900)],
      {},
    )
    expect(grid.rows.map((r) => r.key)).toEqual(['PROJ-1'])
    expect(grid.rows[0].cells[DAYS[0]].pending?.seconds).toBe(3600)
  })

  it('flags sent time whose tracked time changed', () => {
    const grid = buildGrid(
      DAYS,
      [worklog('1', 'PROJ-1', 3600)],
      [suggestion('ticket:PROJ-1', 5400)],
      [link('1', 'ticket:PROJ-1', 3600)],
      {},
    )
    const cell = grid.rows[0].cells[DAYS[0]]
    expect(cell.pending).toBeNull()
    expect(cell.outdated?.worklog.id).toBe('1')
    expect(grid.pendingSeconds).toBe(1800)
  })

  it('treats a link to a worklog deleted in Jira as never sent', () => {
    const grid = buildGrid(
      DAYS,
      [],
      [suggestion('ticket:PROJ-1', 3600)],
      [link('1', 'ticket:PROJ-1', 3600)],
      {},
    )
    expect(grid.rows[0].cells[DAYS[0]].pending?.seconds).toBe(3600)
  })

  it('lists time that needs a ticket after the tickets', () => {
    const grid = buildGrid(
      DAYS,
      [worklog('1', 'PROJ-1', 900, DAYS[1])],
      [suggestion('task:Meeting', 7200)],
      [],
      {},
    )
    expect(grid.rows.map((r) => [r.key, r.issueKey, r.label])).toEqual([
      ['PROJ-1', 'PROJ-1', null],
      ['task:Meeting', null, 'Meeting'],
    ])
    expect(grid.daySeconds).toEqual({ [DAYS[0]]: 0, [DAYS[1]]: 900 })
  })

  it('keeps the given rows in place, even when empty', () => {
    const grid = buildGrid(
      DAYS,
      [worklog('1', 'PROJ-1', 900), worklog('2', 'PROJ-2', 9000)],
      [],
      [],
      {},
      ['PROJ-1', 'PROJ-9'],
    )
    expect(grid.rows.map((r) => r.key)).toEqual(['PROJ-1', 'PROJ-9', 'PROJ-2'])
  })
})

describe('longSessions', () => {
  it('finds sessions that probably were left running', () => {
    const normal = session('2026-12-21T09:00', 2, 'a')
    const forgotten = session('2026-12-21T09:00', 9, 'b')
    expect(longSessions([normal, forgotten])).toEqual([forgotten])
  })
})
