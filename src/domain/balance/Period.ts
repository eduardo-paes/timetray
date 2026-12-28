import { daysFrom } from '../../shared/utils'

export type PeriodKind = 'week' | 'month' | 'year' | 'custom'

/** Local dates, both included. */
export interface DateRange {
  from: string
  to: string
}

function monthRange(year: number, month: number): DateRange {
  const first = new Date(year, month - 1, 1)
  const last = new Date(year, month, 0)
  const prefix = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}`
  return { from: `${prefix}-01`, to: `${prefix}-${last.getDate()}` }
}

/** The calendar week (from Monday), month or year that contains the date. */
export function periodAround(kind: Exclude<PeriodKind, 'custom'>, date: string): DateRange {
  const [year, month] = date.split('-').map(Number)
  if (kind === 'year') return { from: `${year}-01-01`, to: `${year}-12-31` }
  if (kind === 'month') return monthRange(year, month)
  const weekday = (new Date(`${date}T12:00:00`).getDay() + 6) % 7
  return { from: daysFrom(date, -weekday), to: daysFrom(date, 6 - weekday) }
}

export function shiftPeriod(kind: PeriodKind, range: DateRange, delta: number): DateRange {
  const [year, month] = range.from.split('-').map(Number)
  if (kind === 'year') return periodAround('year', `${year + delta}-01-01`)
  if (kind === 'month') return monthRange(year, month + delta)
  const length = datesIn(range).length
  return { from: daysFrom(range.from, length * delta), to: daysFrom(range.to, length * delta) }
}

export function datesIn({ from, to }: DateRange): string[] {
  const dates: string[] = []
  for (let date = from; date <= to; date = daysFrom(date, 1)) dates.push(date)
  return dates
}

export function isWeekday(date: string): boolean {
  const day = new Date(`${date}T12:00:00`).getDay()
  return day !== 0 && day !== 6
}
