import { WorkSession } from '../session/WorkSession'

const HOUR_MS = 3_600_000
const MIN_HOURS = 8

export interface RibbonBlock {
  session: WorkSession
  /** Position and size on the ribbon, in percent. */
  left: number
  width: number
}

export interface DayRibbon {
  fromHour: number
  toHour: number
  blocks: RibbonBlock[]
  /** Position of the current time, or null when it is outside the ribbon. */
  now: number | null
  /** Time between the first and the last session that belongs to none. */
  gapSeconds: number
}

/** Places a day's sessions, sorted by start, on a line that only covers the hours in use. */
export function buildDayRibbon(date: string, sessions: WorkSession[], now: number): DayRibbon {
  const midnight = new Date(`${date}T00:00:00`).getTime()
  // A session that runs past midnight counts on the day it started, so cut it there
  const hourOf = (ms: number) => Math.min(Math.max((ms - midnight) / HOUR_MS, 0), 24)
  const spans = sessions.map((session) => ({
    session,
    start: hourOf(Date.parse(session.startedAt)),
    end: hourOf(session.endedAt ? Date.parse(session.endedAt) : now),
  }))

  let fromHour = 9
  let toHour = 9
  let gapHours = 0
  if (spans.length > 0) {
    fromHour = Math.min(Math.floor(spans[0].start), 23)
    let lastEnd = spans[0].start
    for (const { start, end } of spans) {
      gapHours += Math.max(0, start - lastEnd)
      lastEnd = Math.max(lastEnd, end)
    }
    toHour = Math.ceil(lastEnd)
  }
  toHour = Math.min(Math.max(toHour, fromHour + MIN_HOURS), 24)
  fromHour = Math.min(fromHour, toHour - MIN_HOURS)

  const percent = (hours: number) => (hours / (toHour - fromHour)) * 100
  const nowHour = (now - midnight) / HOUR_MS
  return {
    fromHour,
    toHour,
    blocks: spans.map(({ session, start, end }) => ({
      session,
      left: percent(start - fromHour),
      width: percent(Math.max(0, end - start)),
    })),
    now: nowHour >= fromHour && nowHour <= toHour ? percent(nowHour - fromHour) : null,
    gapSeconds: Math.round(gapHours * 3600),
  }
}
