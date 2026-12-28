import { describe, expect, it } from 'vitest'
import { ReportEntry } from '../timesheet/Report'
import { buildBalance, parseBalanceSettings, toSource, toTarget } from './Balance'

const HOUR = 3600

function hours(date: string, count: number, issueKey = 'PROJ-1'): ReportEntry {
  return { date, issueKey, summary: `About ${issueKey}`, seconds: count * HOUR, comment: null }
}

const settings = {
  ...parseBalanceSettings(undefined),
  hourlyRate: 20,
  targetCurrency: 'BRL',
  conversionRate: 5.5,
}
const week = { from: '2026-12-14', to: '2026-12-20' }

describe('parseBalanceSettings', () => {
  it('fills what was never saved with the defaults', () => {
    const saved = JSON.stringify({ hourlyRate: 30 })
    expect(parseBalanceSettings(saved)).toMatchObject({
      hourlyRate: 30,
      sourceCurrency: 'USD',
      conversionRate: 1,
    })
  })

  it('falls back to the defaults when the saved value is broken', () => {
    expect(parseBalanceSettings('{').hourlyRate).toBe(0)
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
  it('accumulates day by day and totals each ticket', () => {
    const entries = [
      hours('2026-12-14', 2),
      hours('2026-12-14', 6, 'PROJ-2'),
      hours('2026-12-16', 3),
    ]
    const balance = buildBalance(week, entries, '2027-01-10')
    expect(balance.totalSeconds).toBe(11 * HOUR)
    expect(balance.activeDays).toBe(2)
    expect(balance.buckets.map((b) => b.accumulated / HOUR)).toEqual([8, 8, 11, 11, 11, 11, 11])
    expect(balance.tickets.map((t) => [t.issueKey, t.seconds / HOUR])).toEqual([
      ['PROJ-2', 6],
      ['PROJ-1', 5],
    ])
    expect(balance.forecastSeconds).toBeNull()
  })

  it('groups long periods by month', () => {
    const year = { from: '2026-01-01', to: '2026-12-31' }
    const entries = [hours('2026-01-05', 2), hours('2026-01-31', 3), hours('2026-03-02', 1)]
    const { buckets } = buildBalance(year, entries, '2027-01-10')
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
    const entries = [hours('2026-12-14', 8), hours('2026-12-15', 6), hours('2026-12-16', 2)]
    const balance = buildBalance(week, entries, '2026-12-16')
    expect(balance.forecastSeconds).toBe((16 + 5 + 14) * HOUR)
  })

  it('has no forecast before a first full day', () => {
    const balance = buildBalance(week, [hours('2026-12-14', 3)], '2026-12-14')
    expect(balance.forecastSeconds).toBeNull()
  })
})
