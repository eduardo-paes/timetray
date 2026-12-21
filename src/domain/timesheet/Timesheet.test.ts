import { describe, expect, it } from 'vitest'
import { Task } from '../task/Task'
import { WorkSession } from '../session/WorkSession'
import {
  TimesheetRules,
  buildTimesheet,
  defaultRules,
  parseProjects,
  parseRules,
  roundToQuarter,
} from './Timesheet'

const TASK_NAMES = ['Meeting', 'Jira Ticket', 'Break', 'Integration Tests', 'PR Review']
const tasks = TASK_NAMES.map((name) => ({ id: name, name }) as Task)
const defaults = defaultRules(tasks)
const rules: TimesheetRules = {
  generalKey: 'PROJ-100',
  ticketProjects: ['PROJ'],
  tasks: { ...defaults.tasks, Meeting: { kind: 'issue', issueKey: 'PROJ-200' } },
}

let nextStart = Date.UTC(2026, 11, 17, 12)

function session(taskId: string, minutes: number, description: string | null = null): WorkSession {
  const startedAt = new Date(nextStart).toISOString()
  nextStart += minutes * 60_000
  return {
    id: startedAt,
    taskId,
    startedAt,
    endedAt: new Date(nextStart).toISOString(),
    source: 'dashboard',
    createdAt: startedAt,
    description,
  }
}

function minutesByKey(sessions: WorkSession[]) {
  const { entries } = buildTimesheet(sessions, tasks, rules)
  return Object.fromEntries(entries.map((e) => [e.issueKey, e.seconds / 60]))
}

describe('roundToQuarter', () => {
  it.each([
    [2, 15],
    [22, 15],
    [23, 30],
    [66, 60],
    [167, 165],
  ])('rounds %i minutes to %i', (raw, rounded) => {
    expect(roundToQuarter(raw * 60)).toBe(rounded * 60)
  })
})

describe('buildTimesheet', () => {
  it('adds up tickets across tasks and shared sessions', () => {
    expect(
      minutesByKey([
        session('Meeting', 122),
        session('Jira Ticket', 41, 'PROJ-11'),
        session('Jira Ticket', 101, 'PROJ-11, PROJ-12, PROJ-13, PROJ-14'),
        session('Jira Ticket', 54, 'PROJ-12, PROJ-14'),
        session('Jira Ticket', 4, 'PROJ-15, PROJ-16'),
      ]),
    ).toEqual({
      'PROJ-200': 120,
      'PROJ-11': 60,
      'PROJ-12': 45,
      'PROJ-13': 30,
      'PROJ-14': 45,
      'PROJ-15': 15,
      'PROJ-16': 15,
    })
  })

  it('splits a session equally between all the tickets it names', () => {
    expect(minutesByKey([session('Jira Ticket', 45, 'PROJ-123, PROJ-124, PROJ-125')])).toEqual({
      'PROJ-123': 15,
      'PROJ-124': 15,
      'PROJ-125': 15,
    })
  })

  it('never logs Break, even with a ticket in the description', () => {
    expect(minutesByKey([session('Break', 60), session('Break', 60, 'PROJ-1')])).toEqual({})
  })

  it('asks for a ticket when the key belongs to another project', () => {
    const { unassigned } = buildTimesheet([session('Jira Ticket', 39, 'OPS-7')], tasks, rules)
    expect(unassigned.map((u) => u.label)).toEqual(['Jira Ticket: OPS-7'])
  })

  it('prefers the ticket in the description over the task mapping', () => {
    expect(minutesByKey([session('PR Review', 30, 'fixing proj-17')])).toEqual({ 'PROJ-17': 30 })
  })

  it('counts a repeated key once and ignores text that only looks like a key', () => {
    expect(minutesByKey([session('Jira Ticket', 60, 'PROJ-1 UTF-8 PROJ-1, XPROJ-3')])).toEqual({
      'PROJ-1': 60,
    })
  })

  it('asks for a ticket when the task needs one', () => {
    const { entries, unassigned } = buildTimesheet(
      [session('Jira Ticket', 71), session('Jira Ticket', 10, 'cleanup')],
      tasks,
      rules,
    )
    expect(entries).toEqual([])
    expect(unassigned.map((u) => [u.label, u.rawSeconds / 60])).toEqual([
      ['Jira Ticket', 71],
      ['Jira Ticket: cleanup', 10],
    ])
  })

  it('starts the entry at the first session and leaves the running one out', () => {
    const first = session('Meeting', 30)
    const running = { ...session('Meeting', 60), endedAt: null }
    const { entries, hasRunning } = buildTimesheet([first, running], tasks, rules)
    expect(entries[0]).toMatchObject({ startedAt: first.startedAt, seconds: 1800 })
    expect(hasRunning).toBe(true)
  })

  it('sends tasks created later to the general ticket', () => {
    const added = { id: 'new', name: 'Onboarding' } as Task
    const { entries } = buildTimesheet([session('new', 30)], [...tasks, added], rules)
    expect(entries[0].issueKey).toBe('PROJ-100')
  })
})

describe('without a general ticket', () => {
  it('asks for a ticket instead of losing the time', () => {
    const { entries, unassigned } = buildTimesheet(
      [session('PR Review', 30), session('Jira Ticket', 60, 'PROJ-2')],
      tasks,
      { ...rules, generalKey: '' },
    )
    expect(entries.map((e) => [e.issueKey, e.seconds / 60])).toEqual([['PROJ-2', 60]])
    expect(unassigned.map((u) => [u.label, u.rawSeconds / 60])).toEqual([['PR Review', 30]])
  })
})

describe('parseProjects', () => {
  it('reads a comma separated list and drops invalid names', () => {
    expect(parseProjects('abc, OPS2 ,, (.*), ABC')).toEqual(['ABC', 'OPS2'])
  })
})

describe('parseRules', () => {
  it('falls back to the defaults when nothing valid is saved', () => {
    expect(parseRules(undefined, tasks)).toEqual(defaults)
    expect(parseRules('{broken', tasks)).toEqual(defaults)
    expect(parseRules('null', tasks)).toEqual(defaults)
  })

  it('keeps saved choices', () => {
    const saved = { ...rules, generalKey: 'PROJ-5' }
    expect(parseRules(JSON.stringify(saved), tasks)).toEqual(saved)
  })
})
