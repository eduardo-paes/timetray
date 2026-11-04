import { describe, it, expect } from 'vitest'
import { buildDaySummary } from './DaySummary'
import { WorkSession } from '../session/WorkSession'
import { Task } from '../task/Task'

function makeSession(overrides: Partial<WorkSession>): WorkSession {
  return {
    id: 'test-id',
    taskId: 'task-1',
    startedAt: '2024-01-01T09:00:00.000Z',
    endedAt: '2024-01-01T10:00:00.000Z',
    source: 'dashboard',
    createdAt: '2024-01-01T00:00:00.000Z',
    description: null,
    ...overrides,
  }
}

function makeTask(overrides: Partial<Task>): Task {
  return {
    id: 'task-1',
    name: 'Dev',
    color: '#C87A2B',
    enabled: true,
    taskOrder: 0,
    hotkey: null,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('buildDaySummary', () => {
  it('returns an empty summary when there are no sessions', () => {
    const summary = buildDaySummary('2024-01-01', [], [])
    expect(summary).toEqual({
      date: '2024-01-01',
      totalSeconds: 0,
      taskBreakdown: [],
      sessionCount: 0,
      longestStreak: 0,
    })
  })

  it('aggregates seconds per task, sorted by time spent, with percentages', () => {
    const tasks = [makeTask({ id: 'a', name: 'A' }), makeTask({ id: 'b', name: 'B' })]
    const sessions = [
      makeSession({
        taskId: 'a',
        startedAt: '2024-01-01T09:00:00.000Z',
        endedAt: '2024-01-01T09:30:00.000Z',
      }),
      makeSession({
        taskId: 'b',
        startedAt: '2024-01-01T09:30:00.000Z',
        endedAt: '2024-01-01T11:00:00.000Z',
      }),
      makeSession({
        taskId: 'a',
        startedAt: '2024-01-01T11:00:00.000Z',
        endedAt: '2024-01-01T11:30:00.000Z',
      }),
    ]
    const summary = buildDaySummary('2024-01-01', sessions, tasks)
    expect(summary.totalSeconds).toBe(9000)
    expect(summary.sessionCount).toBe(3)
    expect(summary.longestStreak).toBe(5400)
    expect(summary.taskBreakdown.map((b) => [b.task.name, b.seconds, b.percentage])).toEqual([
      ['B', 5400, 60],
      ['A', 3600, 40],
    ])
  })

  it('reflects the current task name and color, so renames show up without a reload', () => {
    const sessions = [makeSession({ taskId: 'a' })]
    const before = buildDaySummary('2024-01-01', sessions, [
      makeTask({ id: 'a', name: 'Old', color: '#111111' }),
    ])
    const after = buildDaySummary('2024-01-01', sessions, [
      makeTask({ id: 'a', name: 'New', color: '#222222' }),
    ])
    expect(before.taskBreakdown[0].task).toEqual({ id: 'a', name: 'Old', color: '#111111' })
    expect(after.taskBreakdown[0].task).toEqual({ id: 'a', name: 'New', color: '#222222' })
  })

  it('falls back to Unknown for sessions whose task no longer exists', () => {
    const summary = buildDaySummary('2024-01-01', [makeSession({ taskId: 'gone' })], [])
    expect(summary.taskBreakdown[0].task).toEqual({ id: 'gone', name: 'Unknown', color: null })
  })
})
