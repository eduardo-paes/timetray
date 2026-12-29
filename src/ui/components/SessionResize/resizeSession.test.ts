import { describe, it, expect } from 'vitest'
import {
  MIN_SESSION_MS,
  buildChanges,
  buildResizeContext,
  clockToMs,
  endLimits,
  parseClock,
  startLimits,
} from './resizeSession'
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

const ms = (iso: string) => new Date(iso).getTime()
const NOW = ms('2024-01-01T18:00:00.000Z')
const DATE = new Date(ms('2024-01-01T12:00:00.000Z')).toLocaleDateString('sv-SE')

const a = makeSession({
  id: 'a',
  startedAt: '2024-01-01T09:00:00.000Z',
  endedAt: '2024-01-01T10:00:00.000Z',
})
const b = makeSession({
  id: 'b',
  startedAt: '2024-01-01T10:00:00.000Z',
  endedAt: '2024-01-01T11:00:00.000Z',
})
const c = makeSession({
  id: 'c',
  startedAt: '2024-01-01T11:30:00.000Z',
  endedAt: '2024-01-01T12:00:00.000Z',
})

describe('buildResizeContext', () => {
  it('picks chronological neighbors regardless of input order', () => {
    const ctx = buildResizeContext([c, a, b], 'b', DATE, NOW)!
    expect(ctx.prev?.session.id).toBe('a')
    expect(ctx.next?.session.id).toBe('c')
    expect(ctx.windowStart).toBe(ms(a.startedAt))
    expect(ctx.windowEnd).toBe(ms(c.endedAt!))
  })

  it('returns null for an unknown session', () => {
    expect(buildResizeContext([a, b], 'zzz', DATE, NOW)).toBeNull()
  })

  it('pads the window on sides without neighbors, without passing now', () => {
    const active = makeSession({ id: 'x', startedAt: '2024-01-01T17:50:00.000Z', endedAt: null })
    const ctx = buildResizeContext([c, active], 'x', DATE, NOW)!
    expect(ctx.isCurrentActive).toBe(true)
    expect(ctx.current.end).toBe(NOW)
    expect(ctx.windowEnd).toBe(NOW)
  })
})

describe('limits', () => {
  it('keeps every session at least one minute long', () => {
    const ctx = buildResizeContext([a, b, c], 'b', DATE, NOW)!
    expect(startLimits(ctx, ms(b.endedAt!))).toEqual({
      min: ms(a.startedAt) + MIN_SESSION_MS,
      max: ms(b.endedAt!) - MIN_SESSION_MS,
    })
    expect(endLimits(ctx, ms(b.startedAt))).toEqual({
      min: ms(b.startedAt) + MIN_SESSION_MS,
      max: ms(c.endedAt!) - MIN_SESSION_MS,
    })
  })
})

describe('typed times', () => {
  it('understands the usual ways to write a time', () => {
    const inputs = ['9:05', '09:05', '905', '0905', '9h05', '9.05', ' 9 : 05 ']
    expect(inputs.map(parseClock)).toEqual(inputs.map(() => 9 * 60 + 5))
    expect(['9', '14h', '0:00'].map(parseClock)).toEqual([540, 840, 0])
  })

  it('refuses what is not a time', () => {
    expect(['', 'abc', '24:00', '12:60', '9:5', '12345', '-1'].map(parseClock)).toEqual(
      new Array(7).fill(null),
    )
  })

  it('reaches the whole day when there is no neighbor, but never the future', () => {
    const ctx = buildResizeContext([b], 'b', DATE, NOW)!
    expect(startLimits(ctx, ctx.current.end).min).toBe(new Date(`${DATE}T00:00:00`).getTime())
    expect(endLimits(ctx, ctx.current.start).max).toBe(
      Math.min(NOW, new Date(`${DATE}T23:59:59.999`).getTime()),
    )
  })

  it('reads a time past midnight as the next day only when that fits', () => {
    const at = (day: string, time: string) => new Date(`2024-01-${day}T${time}:00`).getTime()
    const overnight = { min: at('01', '23:01'), max: at('02', '02:00') }
    expect(clockToMs(30, '2024-01-01', overnight)).toBe(at('02', '00:30'))
    expect(clockToMs(23 * 60 + 30, '2024-01-01', overnight)).toBe(at('01', '23:30'))
    expect(clockToMs(3 * 60, '2024-01-01', overnight)).toBe(at('01', '03:00'))
  })
})

describe('buildChanges', () => {
  it('returns nothing when the draft matches the original', () => {
    const ctx = buildResizeContext([a, b, c], 'b', DATE, NOW)!
    expect(buildChanges(ctx, ctx.current.start, ctx.current.end)).toEqual([])
  })

  it('moves a contiguous previous session along with the start', () => {
    const ctx = buildResizeContext([a, b, c], 'b', DATE, NOW)!
    const newStart = ms('2024-01-01T10:20:00.000Z')
    expect(buildChanges(ctx, newStart, ctx.current.end)).toEqual([
      { id: 'a', startedAt: a.startedAt, endedAt: '2024-01-01T10:20:00.000Z' },
      { id: 'b', startedAt: '2024-01-01T10:20:00.000Z', endedAt: b.endedAt },
    ])
  })

  it('leaves a detached next session alone until the session overlaps it', () => {
    const ctx = buildResizeContext([a, b, c], 'b', DATE, NOW)!
    const intoGap = ms('2024-01-01T11:15:00.000Z')
    expect(buildChanges(ctx, ctx.current.start, intoGap).map((ch) => ch.id)).toEqual(['b'])

    const overlapping = ms('2024-01-01T11:45:00.000Z')
    expect(buildChanges(ctx, ctx.current.start, overlapping)).toEqual([
      { id: 'b', startedAt: b.startedAt, endedAt: '2024-01-01T11:45:00.000Z' },
      { id: 'c', startedAt: '2024-01-01T11:45:00.000Z', endedAt: c.endedAt },
    ])
  })

  it('keeps an active session open when its start moves', () => {
    const active = makeSession({ id: 'x', startedAt: '2024-01-01T12:00:00.000Z', endedAt: null })
    const ctx = buildResizeContext([c, active], 'x', DATE, NOW)!
    const newStart = ms('2024-01-01T12:30:00.000Z')
    expect(buildChanges(ctx, newStart, ctx.current.end)).toEqual([
      { id: 'c', startedAt: c.startedAt, endedAt: '2024-01-01T12:30:00.000Z' },
      { id: 'x', startedAt: '2024-01-01T12:30:00.000Z', endedAt: null },
    ])
  })
})
