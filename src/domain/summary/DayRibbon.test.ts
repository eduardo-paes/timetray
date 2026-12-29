import { describe, expect, it } from 'vitest'
import { WorkSession } from '../session/WorkSession'
import { buildDayRibbon } from './DayRibbon'

const DATE = '2026-12-28'
// Local times, so the expectations hold in any timezone
const at = (time: string, date = DATE) => new Date(`${date}T${time}:00`)

function session(from: string, to: string | null, endDate = DATE): WorkSession {
  return {
    id: from,
    taskId: 'dev',
    startedAt: at(from).toISOString(),
    endedAt: to && at(to, endDate).toISOString(),
    source: 'tray',
    createdAt: '',
    description: null,
  }
}

describe('buildDayRibbon', () => {
  it('covers the hours in use and measures the gaps', () => {
    const sessions = [session('08:30', '12:00'), session('13:00', '18:00')]
    const ribbon = buildDayRibbon(DATE, sessions, at('10:00', '2026-12-30').getTime())
    expect(ribbon).toMatchObject({ fromHour: 8, toHour: 18, now: null, gapSeconds: 3600 })
    expect(ribbon.blocks.map((b) => [b.left, b.width])).toEqual([
      [5, 35],
      [50, 50],
    ])
  })

  it('grows the running session until now', () => {
    const ribbon = buildDayRibbon(DATE, [session('08:00', null)], at('10:00').getTime())
    expect(ribbon).toMatchObject({ fromHour: 8, toHour: 16, now: 25 })
    expect(ribbon.blocks[0].width).toBe(25)
  })

  it('cuts a session at midnight and keeps a readable span late in the day', () => {
    const late = session('22:00', '03:00', '2026-12-29')
    const ribbon = buildDayRibbon(DATE, [late], at('09:00', '2026-12-29').getTime())
    expect(ribbon).toMatchObject({ fromHour: 16, toHour: 24, now: null })
    expect(ribbon.blocks[0]).toMatchObject({ left: 75, width: 25 })
  })

  it('does not count overlapping sessions as gaps', () => {
    const sessions = [
      session('08:00', '12:00'),
      session('09:00', '10:00'),
      session('12:00', '13:00'),
    ]
    expect(buildDayRibbon(DATE, sessions, at('14:00').getTime()).gapSeconds).toBe(0)
  })
})
