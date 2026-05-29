import { describe, it, expect } from 'vitest'
import { groupByDescription } from './groupByDescription'
import { WorkSession } from '../../../domain/session/WorkSession'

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

describe('groupByDescription', () => {
  it('groups sessions with same description regardless of casing and surrounding whitespace', () => {
    const sessions = [
      makeSession({ description: 'Bug Fix', startedAt: '2024-01-01T09:00:00.000Z', endedAt: '2024-01-01T10:00:00.000Z' }),
      makeSession({ description: ' bug fix ', startedAt: '2024-01-01T10:00:00.000Z', endedAt: '2024-01-01T10:30:00.000Z' }),
      makeSession({ description: 'BUG FIX', startedAt: '2024-01-01T11:00:00.000Z', endedAt: '2024-01-01T11:15:00.000Z' }),
    ]
    const groups = groupByDescription(sessions)
    expect(groups).toHaveLength(1)
    expect(groups[0].label).toBe('Bug Fix')
    expect(groups[0].count).toBe(3)
    expect(groups[0].totalSeconds).toBe(3600 + 1800 + 900)
  })

  it('excludes in-progress sessions (those without endedAt)', () => {
    const sessions = [
      makeSession({ description: 'Completed', startedAt: '2024-01-01T09:00:00.000Z', endedAt: '2024-01-01T10:00:00.000Z' }),
      makeSession({ description: 'In Progress', startedAt: '2024-01-01T10:00:00.000Z', endedAt: null }),
    ]
    const groups = groupByDescription(sessions)
    expect(groups).toHaveLength(1)
    expect(groups[0].label).toBe('Completed')
  })

  it('aggregates sessions with null, empty, and whitespace-only descriptions into (no description)', () => {
    const sessions = [
      makeSession({ description: null, startedAt: '2024-01-01T09:00:00.000Z', endedAt: '2024-01-01T10:00:00.000Z' }),
      makeSession({ description: '', startedAt: '2024-01-01T10:00:00.000Z', endedAt: '2024-01-01T10:30:00.000Z' }),
      makeSession({ description: '   ', startedAt: '2024-01-01T11:00:00.000Z', endedAt: '2024-01-01T11:15:00.000Z' }),
    ]
    const groups = groupByDescription(sessions)
    expect(groups).toHaveLength(1)
    expect(groups[0].label).toBe('(no description)')
    expect(groups[0].count).toBe(3)
    expect(groups[0].totalSeconds).toBe(3600 + 1800 + 900)
  })

  it('sorts named groups by totalSeconds descending, with (no description) always last', () => {
    const sessions = [
      makeSession({ description: 'Short', startedAt: '2024-01-01T09:00:00.000Z', endedAt: '2024-01-01T09:15:00.000Z' }),
      makeSession({ description: 'Long', startedAt: '2024-01-01T09:00:00.000Z', endedAt: '2024-01-01T11:00:00.000Z' }),
      makeSession({ description: null, startedAt: '2024-01-01T11:00:00.000Z', endedAt: '2024-01-01T11:30:00.000Z' }),
      makeSession({ description: 'Medium', startedAt: '2024-01-01T09:00:00.000Z', endedAt: '2024-01-01T10:00:00.000Z' }),
    ]
    const groups = groupByDescription(sessions)
    expect(groups).toHaveLength(4)
    expect(groups[0].label).toBe('Long')
    expect(groups[1].label).toBe('Medium')
    expect(groups[2].label).toBe('Short')
    expect(groups[3].label).toBe('(no description)')
  })
})
