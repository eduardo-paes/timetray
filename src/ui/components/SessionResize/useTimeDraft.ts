import { useState } from 'react'
import { WorkSession } from '../../../domain/session/WorkSession'
import { Task } from '../../../domain/task/Task'
import { formatTime } from '../../../shared/utils'
import {
  Limits,
  ResizeContext,
  buildChanges,
  clockToMs,
  endLimits,
  parseClock,
  startLimits,
} from './resizeSession'

export const MINUTE_MS = 60_000

export const timeOf = (ms: number) => formatTime(new Date(ms).toISOString())

/** What the user typed in a field and has not been turned into a plain time yet. */
export interface Typed {
  text: string
  /** Complaining while someone is halfway through "10:30" would only be noise. */
  isDone: boolean
}

interface Reading {
  ms: number
  error: string | null
}

function readTime(
  typed: Typed | null,
  current: number,
  date: string,
  limits: Limits,
  explain: (ms: number) => string,
): Reading {
  // Sessions have seconds and the field does not, so the same text must not move the session
  if (!typed || typed.text.trim() === timeOf(current)) return { ms: current, error: null }
  const minutes = parseClock(typed.text)
  if (minutes === null) return { ms: current, error: 'Type a time like 14:30.' }
  const ms = clockToMs(minutes, date, limits)
  if (ms < limits.min || ms > limits.max) return { ms: current, error: explain(ms) }
  return { ms, error: null }
}

export type TimeDraft = ReturnType<typeof useTimeDraft>

/** The times being edited, kept by the dialog so it can save them with the rest. */
export function useTimeDraft(ctx: ResizeContext, date: string, tasks: Task[]) {
  const { prev, current, next } = ctx
  const [draftStart, setDraftStart] = useState(current.start)
  const [draftEnd, setDraftEnd] = useState(current.end)
  const [typedStart, setTypedStart] = useState<Typed | null>(null)
  const [typedEnd, setTypedEnd] = useState<Typed | null>(null)
  const [view, setView] = useState({ start: ctx.windowStart, end: ctx.windowEnd })

  const nameOf = (session: WorkSession) =>
    tasks.find((t) => t.id === session.taskId)?.name ?? 'Unknown'

  const startReading = readTime(typedStart, draftStart, date, startLimits(ctx, draftEnd), (ms) => {
    if (ms >= draftEnd - MINUTE_MS || !prev) return 'The start must be before the end.'
    return `${nameOf(prev.session)} starts at ${timeOf(prev.start)}. The earliest is ${timeOf(startLimits(ctx, draftEnd).min + MINUTE_MS - 1)}.`
  })
  const start = startReading.ms
  const endReading = readTime(typedEnd, draftEnd, date, endLimits(ctx, start), (ms) => {
    if (ms <= start + MINUTE_MS) return 'The end must be after the start.'
    if (!next) return `The session cannot end after ${timeOf(ctx.latest)}.`
    return `${nameOf(next.session)} ends at ${timeOf(next.end)}. The latest is ${timeOf(endLimits(ctx, start).max)}.`
  })
  const end = endReading.ms

  function show(ms: number) {
    setView((v) => ({ start: Math.min(v.start, ms), end: Math.max(v.end, ms) }))
  }

  function moveStart(ms: number) {
    setTypedStart(null)
    setDraftStart(ms)
    show(ms)
  }

  function moveEnd(ms: number) {
    setTypedEnd(null)
    setDraftEnd(ms)
    show(ms)
  }

  return {
    ctx,
    start,
    end,
    view,
    typedStart,
    typedEnd,
    startReading,
    endReading,
    changes: buildChanges(ctx, start, end),
    isValid: !startReading.error && !endReading.error,
    isEdited:
      draftStart !== current.start || draftEnd !== current.end || !!typedStart || !!typedEnd,
    setTypedStart,
    setTypedEnd,
    moveStart,
    moveEnd,
    reset() {
      moveStart(current.start)
      moveEnd(current.end)
    },
  }
}
