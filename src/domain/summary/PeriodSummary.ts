import { WorkSession, elapsedSeconds } from '../session/WorkSession'
import { Task } from '../task/Task'
import { ticketKeys } from '../timesheet/Timesheet'
import { isoToLocalDate } from '../../shared/utils'
import { TaskBreakdownItem, buildDaySummary } from './DaySummary'

const HOUR = 3600
const LONG_SESSION_SECONDS = 8 * HOUR

export interface PeriodSummary {
  totalSeconds: number
  sessionCount: number
  activeDays: number
  days: Array<{ date: string; seconds: number }>
  taskBreakdown: TaskBreakdownItem[]
  /** Seconds tracked per weekday (0 = Monday) and hour of the day. */
  hours: number[][]
  /** Sessions so long that the timer was probably left running. */
  longSessions: WorkSession[]
}

/** Like the calendar, a session counts in full on the day it started. */
export function buildPeriodSummary(
  dates: string[],
  sessions: WorkSession[],
  tasks: Task[],
): PeriodSummary {
  const byDate = new Map(dates.map((date) => [date, 0]))
  const inPeriod = sessions.filter((s) => byDate.has(isoToLocalDate(s.startedAt)))
  const hours = Array.from({ length: 7 }, () => new Array<number>(24).fill(0))

  for (const s of inPeriod) {
    const date = isoToLocalDate(s.startedAt)
    byDate.set(date, byDate.get(date)! + elapsedSeconds(s))
    addToHours(hours, s)
  }

  const days = dates.map((date) => ({ date, seconds: byDate.get(date)! }))
  const { totalSeconds, sessionCount, taskBreakdown } = buildDaySummary('', inPeriod, tasks)
  return {
    totalSeconds,
    sessionCount,
    activeDays: days.filter((d) => d.seconds > 0).length,
    days,
    taskBreakdown,
    hours,
    longSessions: inPeriod.filter((s) => elapsedSeconds(s) > LONG_SESSION_SECONDS),
  }
}

export interface TopicTime {
  label: string
  seconds: number
}

/** Time per ticket or, without one, per description. Several tickets share a session equally. */
export function timeByTopic(sessions: WorkSession[], ticketProjects: string[]): TopicTime[] {
  const topics = new Map<string, TopicTime>()
  for (const s of sessions) {
    const description = s.description?.trim()
    if (!description) continue
    const keys = ticketKeys(description, ticketProjects)
    const labels = keys.length > 0 ? keys : [description]
    for (const label of labels) {
      const topic = topics.get(label.toLowerCase()) ?? { label, seconds: 0 }
      topic.seconds += elapsedSeconds(s) / labels.length
      topics.set(label.toLowerCase(), topic)
    }
  }
  return [...topics.values()].sort((a, b) => b.seconds - a.seconds)
}

function addToHours(hours: number[][], session: WorkSession) {
  let from = new Date(session.startedAt).getTime()
  const end = from + elapsedSeconds(session) * 1000
  while (from < end) {
    const at = new Date(from)
    const nextHour = new Date(from).setMinutes(60, 0, 0)
    const until = Math.min(nextHour, end)
    hours[(at.getDay() + 6) % 7][at.getHours()] += (until - from) / 1000
    from = until
  }
}
