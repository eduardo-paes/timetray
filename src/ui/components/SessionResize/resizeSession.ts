import { WorkSession } from '../../../domain/session/WorkSession'
import { localDayBounds } from '../../../shared/utils'

export const MIN_SESSION_MS = 60_000
const MIN_PADDING_MS = 15 * 60_000
// Boundaries closer than this are treated as one shared edge (switchToTask writes identical
// timestamps, but imported/edited data may be off by a few ms).
const LINK_TOLERANCE_MS = 1_000

interface Span {
  session: WorkSession
  start: number
  end: number
}

export interface ResizeContext {
  prev: Span | null
  current: Span
  next: Span | null
  isCurrentActive: boolean
  /** What the timeline shows at first. */
  windowStart: number
  windowEnd: number
  /** How far the session may reach on a side without a neighbor. */
  earliest: number
  latest: number
}

export interface Limits {
  min: number
  max: number
}

export interface SessionTimeChange {
  id: string
  startedAt: string
  endedAt: string | null
}

function toSpan(session: WorkSession, now: number): Span {
  return {
    session,
    start: new Date(session.startedAt).getTime(),
    end: session.endedAt ? new Date(session.endedAt).getTime() : now,
  }
}

export function buildResizeContext(
  sessions: WorkSession[],
  sessionId: string,
  dateStr: string,
  now: number,
): ResizeContext | null {
  const sorted = [...sessions].sort((a, b) => a.startedAt.localeCompare(b.startedAt))
  const index = sorted.findIndex((s) => s.id === sessionId)
  if (index === -1) return null

  const current = toSpan(sorted[index], now)
  const prev = index > 0 ? toSpan(sorted[index - 1], now) : null
  const next = index < sorted.length - 1 ? toSpan(sorted[index + 1], now) : null

  const padding = Math.max(MIN_PADDING_MS, (current.end - current.start) / 2)
  const dayStart = new Date(localDayBounds(dateStr).start).getTime()
  const dayEnd = new Date(localDayBounds(dateStr).end).getTime()
  // Never let the session grow past "now" or spill into another day, unless it already does
  const endCap = Math.max(current.end, Math.min(now, dayEnd))

  return {
    prev,
    current,
    next,
    isCurrentActive: sorted[index].endedAt === null,
    windowStart: prev ? prev.start : Math.max(dayStart, current.start - padding),
    windowEnd: next ? next.end : Math.min(endCap, current.end + padding),
    earliest: Math.min(dayStart, current.start),
    latest: endCap,
  }
}

export function startLimits(ctx: ResizeContext, draftEnd: number): Limits {
  return {
    min: ctx.prev ? ctx.prev.start + MIN_SESSION_MS : ctx.earliest,
    max: draftEnd - MIN_SESSION_MS,
  }
}

export function endLimits(ctx: ResizeContext, draftStart: number): Limits {
  return {
    min: draftStart + MIN_SESSION_MS,
    max: ctx.next ? ctx.next.end - MIN_SESSION_MS : ctx.latest,
  }
}

export function clamp(value: number, { min, max }: Limits): number {
  return Math.min(max, Math.max(min, value))
}

/** Minutes since midnight from "9:05", "0905", "905", "9h05" or "9"; null when it is no time. */
export function parseClock(text: string): number | null {
  const match = /^(\d{1,2})(?:\s*[:.h]\s*|(?=\d{2}$))(\d{2})$|^(\d{1,2})h?$/i.exec(text.trim())
  if (!match) return null
  const hours = Number(match[1] ?? match[3])
  const minutes = Number(match[2] ?? 0)
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null
}

/** The moment a clock time stands for: on the given day, or on the next one if only that fits. */
export function clockToMs(minutes: number, dateStr: string, { min, max }: Limits): number {
  const at = (day: number) => {
    const date = new Date(`${dateStr}T00:00:00`)
    date.setDate(date.getDate() + day)
    date.setHours(0, minutes)
    return date.getTime()
  }
  const nextDay = at(1)
  return nextDay >= min && nextDay <= max ? nextDay : at(0)
}

// Neighbors that shared an edge with the session keep sharing it; detached neighbors are only
// trimmed when the session would otherwise overlap them.
export function resolveNeighbors(
  ctx: ResizeContext,
  draftStart: number,
  draftEnd: number,
): { prevEnd: number | null; nextStart: number | null } {
  const { prev, current, next } = ctx
  let prevEnd: number | null = null
  let nextStart: number | null = null

  if (prev) {
    const linked = Math.abs(prev.end - current.start) <= LINK_TOLERANCE_MS
    prevEnd = linked ? draftStart : Math.min(prev.end, draftStart)
  }
  if (next) {
    const linked = Math.abs(next.start - current.end) <= LINK_TOLERANCE_MS
    nextStart = linked ? draftEnd : Math.max(next.start, draftEnd)
  }
  return { prevEnd, nextStart }
}

export function buildChanges(
  ctx: ResizeContext,
  draftStart: number,
  draftEnd: number,
): SessionTimeChange[] {
  const { prev, current, next } = ctx
  const { prevEnd, nextStart } = resolveNeighbors(ctx, draftStart, draftEnd)
  const iso = (ms: number) => new Date(ms).toISOString()
  const changes: SessionTimeChange[] = []

  if (prev && prevEnd !== null && prevEnd !== prev.end) {
    changes.push({ id: prev.session.id, startedAt: prev.session.startedAt, endedAt: iso(prevEnd) })
  }

  const endChanged = !ctx.isCurrentActive && draftEnd !== current.end
  if (draftStart !== current.start || endChanged) {
    changes.push({
      id: current.session.id,
      startedAt: iso(draftStart),
      endedAt: ctx.isCurrentActive ? null : iso(draftEnd),
    })
  }

  if (next && nextStart !== null && nextStart !== next.start) {
    changes.push({ id: next.session.id, startedAt: iso(nextStart), endedAt: next.session.endedAt })
  }

  return changes
}
