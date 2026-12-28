import { describe, expect, it } from 'vitest'
import { WorkSession } from '../session/WorkSession'
import { Task } from '../task/Task'
import { buildBalance, parseBalanceSettings, toSource, toTarget } from './Balance'

const HOUR = 3600

function task(id: string, name: string): Task {
  return {
    id,
    name,
    color: null,
    enabled: true,
    taskOrder: 0,
    hotkey: null,
    createdAt: '',
    updatedAt: '',
  }
}

// Local times, so the expectations hold in any timezone
function hours(date: string, count: number, taskId = 'dev'): WorkSession {
  const start = new Date(`${date}T08:00:00`)
  return {
    id: `${taskId}-${date}`,
    taskId,
    startedAt: start.toISOString(),
    endedAt: new Date(start.getTime() + count * HOUR * 1000).toISOString(),
    source: 'tray',
    createdAt: '',
    description: null,
  }
}

const tasks = [task('dev', 'Development'), task('pause', 'Break')]
const settings = {
  ...parseBalanceSettings(undefined, tasks),
  hourlyRate: 20,
  targetCurrency: 'BRL',
  conversionRate: 5.5,
}
const week = { from: '2026-12-14', to: '2026-12-20' }

describe('parseBalanceSettings', () => {
  it('pays every task but breaks until told otherwise', () => {
    expect(parseBalanceSettings(undefined, tasks).paidTasks).toEqual({ dev: true, pause: false })
    const saved = JSON.stringify({ hourlyRate: 30, paidTasks: { pause: true } })
    expect(parseBalanceSettings(saved, tasks)).toMatchObject({
      hourlyRate: 30,
      sourceCurrency: 'USD',
      paidTasks: { dev: true, pause: true },
    })
  })

  it('falls back to the defaults when the saved value is broken', () => {
    expect(parseBalanceSettings('{', tasks).hourlyRate).toBe(0)
  })
})

describe('conversion', () => {
  it('converts to the target currency', () => {
    expect(toSource(1.5 * HOUR, settings)).toBe(30)
    expect(toTarget(1.5 * HOUR, settings)).toBe(165)
  })

  it('ignores a leftover rate when both currencies are the same', () => {
    expect(toTarget(HOUR, { ...settings, targetCurrency: 'USD' })).toBe(20)
  })
})

describe('buildBalance', () => {
  it('leaves unpaid tasks out and accumulates day by day', () => {
    const sessions = [
      hours('2026-12-14', 8),
      hours('2026-12-14', 1, 'pause'),
      hours('2026-12-16', 4),
    ]
    const balance = buildBalance(week, sessions, tasks, settings, '2027-01-10')
    expect(balance.paid.totalSeconds).toBe(12 * HOUR)
    expect(balance.unpaidSeconds).toBe(HOUR)
    expect(balance.buckets.map((b) => b.accumulated / HOUR)).toEqual([8, 8, 12, 12, 12, 12, 12])
    expect(balance.forecastSeconds).toBeNull()
  })

  it('pays sessions of a task that no longer exists', () => {
    const balance = buildBalance(week, [hours('2026-12-14', 2, 'x')], tasks, settings, week.from)
    expect(balance.paid.totalSeconds).toBe(2 * HOUR)
  })

  it('groups long periods by month', () => {
    const year = { from: '2026-01-01', to: '2026-12-31' }
    const sessions = [hours('2026-01-05', 2), hours('2026-01-31', 3), hours('2026-03-02', 1)]
    const { buckets } = buildBalance(year, sessions, tasks, settings, '2027-01-10')
    expect(buckets).toHaveLength(12)
    expect(buckets[0]).toEqual({
      from: '2026-01-01',
      to: '2026-01-31',
      seconds: 5 * HOUR,
      accumulated: 5 * HOUR,
    })
    expect(buckets[11].accumulated).toBe(6 * HOUR)
  })

  it('forecasts the weekdays left at the average so far', () => {
    // Mon 8h, Tue 6h: 7h on average. Wed has 2h, so 5h left, plus Thu and Fri.
    const sessions = [hours('2026-12-14', 8), hours('2026-12-15', 6), hours('2026-12-16', 2)]
    const balance = buildBalance(week, sessions, tasks, settings, '2026-12-16')
    expect(balance.forecastSeconds).toBe((16 + 5 + 14) * HOUR)
  })

  it('has no forecast before a first full day', () => {
    const balance = buildBalance(week, [hours('2026-12-14', 3)], tasks, settings, '2026-12-14')
    expect(balance.forecastSeconds).toBeNull()
  })
})
