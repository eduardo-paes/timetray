import { describe, expect, it } from 'vitest'
import { WorkSession } from '../../../domain/session/WorkSession'
import { MIN_BLOCK, layoutBlocks, newestFirst } from './layoutBlocks'

const at = (hm: string) => new Date(`2026-12-30T${hm}:00`).toISOString()
let n = 0
function session(from: string, to: string | null): WorkSession {
  return {
    id: String(n++),
    taskId: 't',
    startedAt: at(from),
    endedAt: to && at(to),
    source: 'tray',
    createdAt: '',
    description: null,
  }
}
const now = new Date(at('11:30')).getTime()

describe('layoutBlocks', () => {
  it('sizes blocks by duration from the hour of the first session', () => {
    const { blocks, hours } = layoutBlocks([session('09:15', '09:30')], now)
    expect(blocks[0]).toMatchObject({ top: 36, height: 36 })
    expect(hours[0]).toEqual({ label: '09:00', top: 0 })
  })

  it('gives short sessions the minimum height, pushing the next one down', () => {
    const { blocks } = layoutBlocks([session('09:00', '09:02'), session('09:02', '09:04')], now)
    expect(blocks.map((b) => [b.top, b.height])).toEqual([
      [0, MIN_BLOCK],
      [MIN_BLOCK, MIN_BLOCK],
    ])
  })

  it('turns a long gap into one band and leaves out the hours inside it', () => {
    const { blocks, gaps, hours } = layoutBlocks(
      [session('09:00', '10:30'), session('12:18', '12:48')],
      now,
    )
    expect(gaps).toEqual([{ top: 216, height: 40, seconds: 6480 }])
    expect(blocks[1].top).toBe(256)
    expect(hours.map((h) => h.label)).toEqual(['09:00', '10:00'])
  })

  it('keeps short gaps at scale and labels hours inside them', () => {
    const { blocks, hours } = layoutBlocks(
      [session('09:40', '09:50'), session('10:10', '10:20')],
      now,
    )
    expect(blocks[1].top).toBe(172)
    expect(hours).toContainEqual({ label: '10:00', top: 148 })
  })

  it('never makes the stretch before the first session a band', () => {
    const { blocks, gaps } = layoutBlocks([session('09:45', '10:00')], now)
    expect(gaps).toEqual([])
    expect(blocks[0].top).toBe(108)
  })

  it('measures the running session up to now', () => {
    const { blocks, height } = layoutBlocks([session('11:00', null)], now)
    expect(blocks[0]).toMatchObject({ top: 0, height: 72 })
    expect(height).toBe(72)
  })

  it('never draws overlapping sessions on top of each other', () => {
    const { blocks } = layoutBlocks([session('09:00', '09:30'), session('09:20', '09:40')], now)
    expect(blocks[1].top).toBe(72)
  })
})

describe('newestFirst', () => {
  it('puts the latest session on top and the first hour at the bottom', () => {
    const { blocks, gaps, hours, height } = newestFirst(
      layoutBlocks([session('09:00', '10:30'), session('12:18', '12:48')], now),
    )
    expect(height).toBe(328)
    expect(blocks.map((b) => [b.top, b.height])).toEqual([
      [112, 216],
      [0, 72],
    ])
    expect(gaps).toEqual([{ top: 72, height: 40, seconds: 6480 }])
    expect(hours.map((h) => [h.label, h.top])).toEqual([
      ['09:00', 328],
      ['10:00', 184],
    ])
  })
})
