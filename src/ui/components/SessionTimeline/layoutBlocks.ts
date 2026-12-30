import { WorkSession } from '../../../domain/session/WorkSession'

export const PX_PER_MINUTE = 2.4
export const MIN_BLOCK = 28
/** From this height a block has room for a second line. */
export const TWO_LINES = 38
const LONG_GAP_MS = 30 * 60_000
const BAND = 26
const BAND_MARGIN = 7
// Whole minutes land on whole tenths of a pixel this way, with no float residue
const MS_PER_PX = 60_000 / PX_PER_MINUTE
const HOUR_MS = 3_600_000

export interface BlockLayout {
  blocks: { id: string; top: number; height: number }[]
  gaps: { top: number; height: number; seconds: number }[]
  hours: { label: string; top: number }[]
  height: number
}

/** Where each session sits on the sidebar's hour ruler. */
export function layoutBlocks(sessions: WorkSession[], now: number): BlockLayout {
  const sorted = [...sessions].sort((a, b) => a.startedAt.localeCompare(b.startedAt))
  const layout: BlockLayout = { blocks: [], gaps: [], hours: [], height: 0 }
  if (sorted.length === 0) return layout

  const first = new Date(sorted[0].startedAt)
  first.setMinutes(0, 0, 0)
  // Stretches of time drawn at a steady rate, so an hour mark can be placed inside one
  const segments: { from: number; to: number; top: number; bottom: number }[] = []
  let y = 0
  let time = first.getTime()

  for (const s of sorted) {
    const start = Math.max(new Date(s.startedAt).getTime(), time)
    const end = Math.max(s.endedAt ? new Date(s.endedAt).getTime() : now, start)
    const gap = start - time
    // The stretch from the ruler's first hour is never a band
    if (gap > LONG_GAP_MS && layout.blocks.length > 0) {
      layout.gaps.push({ top: y, height: BAND + 2 * BAND_MARGIN, seconds: Math.round(gap / 1000) })
      y += BAND + 2 * BAND_MARGIN
    } else if (gap > 0) {
      segments.push({ from: time, to: start, top: y, bottom: y + gap / MS_PER_PX })
      y += gap / MS_PER_PX
    }
    const height = Math.max(MIN_BLOCK, (end - start) / MS_PER_PX)
    segments.push({ from: start, to: end, top: y, bottom: y + height })
    layout.blocks.push({ id: s.id, top: y, height })
    y += height
    time = end
  }

  for (let hour = first.getTime(); hour <= time; hour += HOUR_MS) {
    const seg = segments.find((g) => hour >= g.from && hour <= g.to)
    if (!seg) continue
    const share = seg.to > seg.from ? (hour - seg.from) / (seg.to - seg.from) : 0
    const label = new Date(hour).toTimeString().slice(0, 5)
    layout.hours.push({ label, top: seg.top + share * (seg.bottom - seg.top) })
  }
  layout.height = y
  return layout
}

/** The same ruler read from the bottom up, so the latest session sits on top. */
export function newestFirst(layout: BlockLayout): BlockLayout {
  const { height } = layout
  return {
    blocks: layout.blocks.map((b) => ({ ...b, top: height - b.top - b.height })),
    gaps: layout.gaps.map((g) => ({ ...g, top: height - g.top - g.height })),
    hours: layout.hours.map((h) => ({ ...h, top: height - h.top })),
    height,
  }
}
