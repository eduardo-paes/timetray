import { ReportEntry, TicketTotal, groupByDay, groupByTicket } from '../timesheet/Report'
import { DateRange, datesIn, isWeekday } from './Period'

const MAX_DAILY_BUCKETS = 62

export interface BalanceSettings {
  /** In the source currency. 0 until the user sets it. */
  hourlyRate: number
  sourceCurrency: string
  targetCurrency: string
  /** How much of the target currency one unit of the source currency buys. */
  conversionRate: number
  /** Keep the conversion rate up to date from the web. */
  isAutoRate: boolean
  /** Epoch milliseconds; 0 for a rate the user typed. */
  rateUpdatedAt: number
  rateNextUpdateAt: number
}

export function parseBalanceSettings(json: string | undefined): BalanceSettings {
  const defaults: BalanceSettings = {
    hourlyRate: 0,
    sourceCurrency: 'USD',
    targetCurrency: 'USD',
    conversionRate: 1,
    isAutoRate: true,
    rateUpdatedAt: 0,
    rateNextUpdateAt: 0,
  }
  if (!json) return defaults
  try {
    const saved = JSON.parse(json) as Partial<BalanceSettings> | null
    return { ...defaults, ...saved }
  } catch {
    return defaults
  }
}

export function toSource(seconds: number, settings: BalanceSettings): number {
  return (seconds / 3600) * settings.hourlyRate
}

export function toTarget(seconds: number, settings: BalanceSettings): number {
  const isSame = settings.sourceCurrency === settings.targetCurrency
  return toSource(seconds, settings) * (isSame ? 1 : settings.conversionRate)
}

/** One day, or one month when the period is too long to show every day. */
export interface Bucket extends DateRange {
  seconds: number
  /** Seconds from the start of the period to the end of this bucket. */
  accumulated: number
}

interface DaySeconds {
  date: string
  seconds: number
}

export interface Balance {
  totalSeconds: number
  activeDays: number
  tickets: TicketTotal[]
  buckets: Bucket[]
  /** Seconds expected by the end of the period; null when there is nothing to go by. */
  forecastSeconds: number | null
}

export function buildBalance(range: DateRange, entries: ReportEntry[], today: string): Balance {
  const logged = new Map(groupByDay(entries).map((d) => [d.date, d.seconds]))
  const days = datesIn(range).map((date) => ({ date, seconds: logged.get(date) ?? 0 }))
  const totalSeconds = days.reduce((sum, d) => sum + d.seconds, 0)
  return {
    totalSeconds,
    activeDays: days.filter((d) => d.seconds > 0).length,
    tickets: groupByTicket(entries),
    buckets: toBuckets(days),
    forecastSeconds: forecast(days, totalSeconds, range, today),
  }
}

function toBuckets(days: DaySeconds[]): Bucket[] {
  const isDaily = days.length <= MAX_DAILY_BUCKETS
  const buckets: Bucket[] = []
  let accumulated = 0
  for (const { date, seconds } of days) {
    accumulated += seconds
    const last = buckets[buckets.length - 1]
    if (!isDaily && last?.from.slice(0, 7) === date.slice(0, 7)) {
      last.to = date
      last.seconds += seconds
      last.accumulated = accumulated
    } else {
      buckets.push({ from: date, to: date, seconds, accumulated })
    }
  }
  return buckets
}

/** Assumes every weekday left reaches the average of the days already worked. */
function forecast(
  days: DaySeconds[],
  totalSeconds: number,
  { from, to }: DateRange,
  today: string,
): number | null {
  if (today < from || today > to) return null
  const worked = days.filter((d) => d.date < today && d.seconds > 0)
  if (worked.length === 0) return null
  const average = worked.reduce((sum, d) => sum + d.seconds, 0) / worked.length
  const todaySeconds = days.find((d) => d.date === today)!.seconds
  const leftToday = isWeekday(today) ? Math.max(0, average - todaySeconds) : 0
  const weekdaysLeft = days.filter((d) => d.date > today && isWeekday(d.date)).length
  return totalSeconds + leftToday + average * weekdaysLeft
}
