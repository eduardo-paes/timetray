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
  windowStart: number
  windowEnd: number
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
  }
}

export function startLimits(ctx: ResizeContext, draftEnd: number): { min: number; max: number } {
  return {
    min: ctx.prev ? ctx.prev.start + MIN_SESSION_MS : ctx.windowStart,
    max: draftEnd - MIN_SESSION_MS,
  }
}

export function endLimits(ctx: ResizeContext, draftStart: number): { min: number; max: number } {
  return {
    min: draftStart + MIN_SESSION_MS,
    max: ctx.next ? ctx.next.end - MIN_SESSION_MS : ctx.windowEnd,
  }
}

export function clamp(value: number, { min, max }: { min: number; max: number }): number {
  return Math.min(max, Math.max(min, value))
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
