import { describe, expect, it } from 'vitest'
import { WorkSession } from '../session/WorkSession'
import { buildPeriodSummary, timeByTopic } from './PeriodSummary'

// Local times, so the expectations hold in any timezone
function session(taskId: string, start: string, end: string): WorkSession {
  return {
    id: `${taskId}-${start}`,
    taskId,
    startedAt: new Date(start).toISOString(),
    endedAt: new Date(end).toISOString(),
    source: 'tray',
    createdAt: '',
    description: null,
  }
}

const dates = ['2026-12-14', '2026-12-15', '2026-12-16']

describe('buildPeriodSummary', () => {
  it('totals each day and keeps the empty ones', () => {
    const summary = buildPeriodSummary(
      dates,
      [
        session('a', '2026-12-14T09:00:00', '2026-12-14T10:00:00'),
        session('b', '2026-12-14T10:00:00', '2026-12-14T10:30:00'),
        session('a', '2026-12-16T23:30:00', '2026-12-17T00:30:00'),
      ],
      [],
    )
    expect(summary.days.map((d) => d.seconds)).toEqual([5400, 0, 3600])
    expect(summary).toMatchObject({ totalSeconds: 9000, sessionCount: 3, activeDays: 2 })
    expect(summary.taskBreakdown.map((t) => t.seconds)).toEqual([7200, 1800])
  })

  it('ignores sessions outside the period', () => {
    const outside = session('a', '2026-12-13T09:00:00', '2026-12-13T10:00:00')
    expect(buildPeriodSummary(dates, [outside], []).totalSeconds).toBe(0)
  })

  it('splits a session over the hours and weekdays it covers', () => {
    const { hours } = buildPeriodSummary(
      dates,
      [session('a', '2026-12-14T22:45:00', '2026-12-15T00:15:00')],
      [],
    )
    expect(hours[0][22]).toBe(900)
    expect(hours[0][23]).toBe(3600)
    expect(hours[1][0]).toBe(900)
  })

  it('points out sessions longer than 8 hours', () => {
    const normal = session('a', '2026-12-14T09:00:00', '2026-12-14T17:00:00')
    const forgotten = session('a', '2026-12-15T17:00:00', '2026-12-16T09:00:00')
    expect(buildPeriodSummary(dates, [normal, forgotten], []).longSessions).toEqual([forgotten])
  })
})

describe('timeByTopic', () => {
  const hour = (description: string | null) => ({
    ...session('a', '2026-12-14T09:00:00', '2026-12-14T10:00:00'),
    description,
  })

  it('shares a session equally between its tickets', () => {
    const sessions = [hour('PROJ-1, PROJ-2'), hour('fix proj-1'), hour('Planning'), hour(null)]
    expect(timeByTopic(sessions, ['PROJ'])).toEqual([
      { label: 'PROJ-1', seconds: 5400 },
      { label: 'Planning', seconds: 3600 },
      { label: 'PROJ-2', seconds: 1800 },
    ])
  })

  it('goes by description when no ticket project is set', () => {
    expect(timeByTopic([hour('PROJ-1'), hour('proj-1 ')], [])).toEqual([
      { label: 'PROJ-1', seconds: 7200 },
    ])
  })
})
