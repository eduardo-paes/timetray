import { WorkSession } from '../session/WorkSession'
import { PeriodSummary, buildPeriodSummary } from '../summary/PeriodSummary'
import { Task } from '../task/Task'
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
  paidTasks: Record<string, boolean>
}

export function parseBalanceSettings(json: string | undefined, tasks: Task[]): BalanceSettings {
  const defaults: BalanceSettings = {
    hourlyRate: 0,
    sourceCurrency: 'USD',
    targetCurrency: 'USD',
    conversionRate: 1,
    isAutoRate: true,
    rateUpdatedAt: 0,
    rateNextUpdateAt: 0,
    paidTasks: Object.fromEntries(
      tasks.map((t) => [t.id, t.name.trim().toLowerCase() !== 'break']),
    ),
  }
  if (!json) return defaults
  try {
    const saved = JSON.parse(json) as Partial<BalanceSettings> | null
    return { ...defaults, ...saved, paidTasks: { ...defaults.paidTasks, ...saved?.paidTasks } }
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
  /** Paid seconds from the start of the period to the end of this bucket. */
  accumulated: number
}

export interface Balance {
  paid: PeriodSummary
  unpaidSeconds: number
  buckets: Bucket[]
  /** Paid seconds expected by the end of the period; null when there is nothing to go by. */
  forecastSeconds: number | null
}

export function buildBalance(
  range: DateRange,
  sessions: WorkSession[],
  tasks: Task[],
  settings: BalanceSettings,
  today: string,
): Balance {
  const dates = datesIn(range)
  const isPaid = (s: WorkSession) => settings.paidTasks[s.taskId] ?? true
  const paid = buildPeriodSummary(dates, sessions.filter(isPaid), tasks)
  const unpaid = buildPeriodSummary(
    dates,
    sessions.filter((s) => !isPaid(s)),
    tasks,
  )
  return {
    paid,
    unpaidSeconds: unpaid.totalSeconds,
    buckets: toBuckets(paid.days),
    forecastSeconds: forecast(paid, range, today),
  }
}

function toBuckets(days: PeriodSummary['days']): Bucket[] {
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
function forecast(paid: PeriodSummary, { from, to }: DateRange, today: string): number | null {
  if (today < from || today > to) return null
  const worked = paid.days.filter((d) => d.date < today && d.seconds > 0)
  if (worked.length === 0) return null
  const average = worked.reduce((sum, d) => sum + d.seconds, 0) / worked.length
  const todaySeconds = paid.days.find((d) => d.date === today)!.seconds
  const leftToday = isWeekday(today) ? Math.max(0, average - todaySeconds) : 0
  const weekdaysLeft = paid.days.filter((d) => d.date > today && isWeekday(d.date)).length
  return paid.totalSeconds + leftToday + average * weekdaysLeft
}
