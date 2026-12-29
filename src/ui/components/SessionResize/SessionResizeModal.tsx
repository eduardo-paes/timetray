import {
  KeyboardEvent as ReactKeyboardEvent,
  RefObject,
  ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react'
import { ArrowRight, X } from 'lucide-react'
import { WorkSession } from '../../../domain/session/WorkSession'
import { Task } from '../../../domain/task/Task'
import { formatHours } from '../../../shared/duration'
import { formatTime } from '../../../shared/utils'
import {
  Limits,
  ResizeContext,
  SessionTimeChange,
  buildChanges,
  buildResizeContext,
  clamp,
  clockToMs,
  endLimits,
  parseClock,
  resolveNeighbors,
  startLimits,
} from './resizeSession'

interface Props {
  sessions: WorkSession[]
  sessionId: string
  selectedDate: string
  tasks: Task[]
  onSave: (changes: SessionTimeChange[]) => Promise<void>
  onClose: () => void
}

const MINUTE_MS = 60_000
const TICK_MINUTES = [5, 10, 15, 30, 60, 120, 180]
const MAX_TICKS = 7
const NO_COLOR = '#7B8794'

const timeOf = (ms: number) => formatTime(new Date(ms).toISOString())
const lengthOf = (start: number, end: number) => formatHours((end - start) / 1000)

/** What the user typed in a field and has not been turned into a plain time yet. */
interface Typed {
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

export function SessionResizeModal({
  sessions,
  sessionId,
  selectedDate,
  tasks,
  onSave,
  onClose,
}: Props) {
  // Frozen at open so the window and the active session's "now" don't shift mid-drag
  const [ctx] = useState(() => buildResizeContext(sessions, sessionId, selectedDate, Date.now()))

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  if (!ctx) return null
  return (
    <div
      className="fixed inset-0 bg-obs-950/80 flex items-center justify-center z-50 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <ResizeForm ctx={ctx} date={selectedDate} tasks={tasks} onSave={onSave} onClose={onClose} />
    </div>
  )
}

interface FormProps {
  ctx: ResizeContext
  date: string
  tasks: Task[]
  onSave: (changes: SessionTimeChange[]) => Promise<void>
  onClose: () => void
}

function ResizeForm({ ctx, date, tasks, onSave, onClose }: FormProps) {
  const { prev, current, next, isCurrentActive } = ctx
  const [draftStart, setDraftStart] = useState(current.start)
  const [draftEnd, setDraftEnd] = useState(current.end)
  const [typedStart, setTypedStart] = useState<Typed | null>(null)
  const [typedEnd, setTypedEnd] = useState<Typed | null>(null)
  const [view, setView] = useState({ start: ctx.windowStart, end: ctx.windowEnd })
  const [saving, setSaving] = useState(false)
  const trackRef = useRef<HTMLDivElement>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  const taskOf = (session: WorkSession) => tasks.find((t) => t.id === session.taskId)
  const nameOf = (session: WorkSession) => taskOf(session)?.name ?? 'Unknown'
  const task = taskOf(current.session)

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

  const changes = buildChanges(ctx, start, end)
  const isValid = !startReading.error && !endReading.error
  const { prevEnd, nextStart } = resolveNeighbors(ctx, start, end)

  function show(ms: number) {
    setView((v) => ({ start: Math.min(v.start, ms), end: Math.max(v.end, ms) }))
  }

  function msFromPointer(clientX: number): number {
    const rect = trackRef.current!.getBoundingClientRect()
    const ratio = clamp((clientX - rect.left) / rect.width, { min: 0, max: 1 })
    return Math.round((view.start + ratio * (view.end - view.start)) / MINUTE_MS) * MINUTE_MS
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

  function reset() {
    moveStart(current.start)
    moveEnd(current.end)
  }

  async function handleSave() {
    if (!isValid || changes.length === 0) return
    setSaving(true)
    setSaveError(null)
    try {
      await onSave(changes)
      onClose()
    } catch (e) {
      setSaveError(String(e))
      setSaving(false)
    }
  }

  const blocks = [
    prev && { session: prev.session, start: prev.start, end: prevEnd! },
    { session: current.session, start, end },
    next && { session: next.session, start: nextStart!, end: next.end },
  ].filter((b) => b !== null)
  const before = current.end - current.start
  const error =
    (typedStart?.isDone && startReading.error) ||
    (typedEnd?.isDone && endReading.error) ||
    saveError

  return (
    <form
      role="dialog"
      aria-modal="true"
      aria-label="Edit time"
      onSubmit={(e) => {
        e.preventDefault()
        handleSave()
      }}
      className="w-full max-w-xl bg-obs-900 border border-obs-500 rounded-[14px] shadow-2xl"
    >
      <div className="flex items-start gap-3 px-6 pt-5">
        <span
          className="w-2.5 h-2.5 mt-2 rounded-full shrink-0"
          style={{ backgroundColor: task?.color ?? NO_COLOR }}
        />
        <div className="flex-1 min-w-0">
          <h3 className="text-lg font-semibold tracking-tight text-steel-primary truncate">
            {nameOf(current.session)}
          </h3>
          <p className="text-xs text-steel-muted truncate">
            {current.session.description ?? 'No note'}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="p-1 -mr-1 text-steel-muted hover:text-steel-primary transition-colors"
        >
          <X size={16} />
        </button>
      </div>

      <div className="px-6 py-5 space-y-5">
        <div>
          <div className="flex items-end gap-3">
            <TimeField
              label="Start"
              value={start}
              typed={typedStart}
              isInvalid={!!typedStart?.isDone && !!startReading.error}
              limits={startLimits(ctx, end)}
              onType={setTypedStart}
              onCommit={() => !startReading.error && moveStart(start)}
              onMove={moveStart}
              autoFocus
            />
            <ArrowRight size={16} className="mb-4 shrink-0 text-steel-muted" />
            {isCurrentActive ? (
              <div className="w-32">
                <div className="mb-1 text-xs text-steel-muted">End</div>
                <div className="h-12 flex items-center text-2xl font-semibold text-copper-bright">
                  now
                </div>
              </div>
            ) : (
              <TimeField
                label="End"
                value={end}
                typed={typedEnd}
                isInvalid={!!typedEnd?.isDone && !!endReading.error}
                limits={endLimits(ctx, start)}
                onType={setTypedEnd}
                onCommit={() => !endReading.error && moveEnd(end)}
                onMove={moveEnd}
              />
            )}
            <div className="ml-auto text-right">
              <div className="mb-1 text-xs text-steel-muted">Duration</div>
              <div className="h-12 flex flex-col items-end justify-center">
                <span className="text-xl font-semibold tabular-nums text-steel-primary">
                  {lengthOf(start, end)}
                </span>
                <Delta ms={end - start - before} />
              </div>
            </div>
          </div>
          <p role="alert" className="mt-2 min-h-4 text-xs text-red-400">
            {error}
          </p>
        </div>

        <Timeline
          blocks={blocks}
          currentId={current.session.id}
          view={view}
          trackRef={trackRef}
          colorOf={(session) => taskOf(session)?.color ?? NO_COLOR}
        >
          <Handle
            label="Start"
            value={start}
            view={view}
            limits={startLimits(ctx, end)}
            msFromPointer={msFromPointer}
            onChange={moveStart}
          />
          {!isCurrentActive && (
            <Handle
              label="End"
              value={end}
              view={view}
              limits={endLimits(ctx, start)}
              msFromPointer={msFromPointer}
              onChange={moveEnd}
            />
          )}
        </Timeline>

        {(prev || next) && (
          <dl className="divide-y divide-obs-500 border-y border-obs-500 text-xs">
            {prev && (
              <NeighborRow
                label="Before"
                name={nameOf(prev.session)}
                color={taskOf(prev.session)?.color ?? NO_COLOR}
                times={`${timeOf(prev.start)} – ${timeOf(prevEnd!)}`}
                delta={prevEnd! - prev.end}
              />
            )}
            {next && (
              <NeighborRow
                label="After"
                name={nameOf(next.session)}
                color={taskOf(next.session)?.color ?? NO_COLOR}
                times={`${timeOf(nextStart!)} – ${next.session.endedAt ? timeOf(next.end) : 'now'}`}
                delta={next.start - nextStart!}
              />
            )}
          </dl>
        )}
      </div>

      <div className="flex items-center gap-2 px-6 py-4 border-t border-obs-500">
        {(changes.length > 0 || typedStart || typedEnd) && (
          <button
            type="button"
            onClick={reset}
            disabled={saving}
            className="text-xs text-steel-muted hover:text-steel-primary transition-colors"
          >
            Reset
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className="ml-auto px-3 py-2 text-sm text-steel-secondary hover:text-steel-primary transition-colors disabled:opacity-40"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving || !isValid || changes.length === 0}
          className="px-4 py-2 text-sm font-medium bg-copper hover:bg-copper-bright text-obs-950 rounded-[10px] transition-colors disabled:opacity-40 disabled:pointer-events-none"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  )
}

interface TimeFieldProps {
  label: string
  value: number
  typed: Typed | null
  isInvalid: boolean
  limits: Limits
  onType: (typed: Typed) => void
  onCommit: () => void
  onMove: (ms: number) => void
  autoFocus?: boolean
}

function TimeField(props: TimeFieldProps) {
  const { label, value, typed, limits } = props

  function onKeyDown(e: ReactKeyboardEvent) {
    if (e.key === 'Escape' && typed) {
      // Only undo the typing; a second Escape closes the dialog
      e.stopPropagation()
      props.onMove(value)
    }
    if (e.key === 'Enter' && typed) props.onType({ ...typed, isDone: true })
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    const step = (e.shiftKey ? 5 : 1) * MINUTE_MS * (e.key === 'ArrowUp' ? 1 : -1)
    props.onMove(clamp(value + step, limits))
  }

  return (
    <label className="block w-32">
      <span className="block mb-1 text-xs text-steel-muted">{label}</span>
      <input
        value={typed?.text ?? timeOf(value)}
        inputMode="numeric"
        autoComplete="off"
        maxLength={7}
        autoFocus={props.autoFocus}
        aria-invalid={props.isInvalid}
        onFocus={(e) => e.target.select()}
        onChange={(e) => props.onType({ text: e.target.value, isDone: false })}
        onBlur={() => {
          if (!typed) return
          props.onType({ ...typed, isDone: true })
          props.onCommit()
        }}
        onKeyDown={onKeyDown}
        className={`w-full h-12 px-3 text-2xl font-mono font-bold tabular-nums rounded-[10px] bg-obs-950 border text-steel-primary outline-hidden transition-colors ${
          props.isInvalid
            ? 'border-red-400'
            : 'border-obs-500 hover:border-steel-disabled focus:border-copper-bright'
        }`}
      />
    </label>
  )
}

interface View {
  start: number
  end: number
}

const percentOf = (ms: number, view: View) => ((ms - view.start) / (view.end - view.start)) * 100

function ticksOf(view: View): number[] {
  const minutes = (view.end - view.start) / MINUTE_MS
  const step = TICK_MINUTES.find((m) => minutes / m <= MAX_TICKS) ?? 240
  const midnight = new Date(view.start).setHours(0, 0, 0, 0)
  const ticks: number[] = []
  const first = Math.ceil((view.start - midnight) / (step * MINUTE_MS))
  for (let i = first; midnight + i * step * MINUTE_MS <= view.end; i++) {
    ticks.push(midnight + i * step * MINUTE_MS)
  }
  return ticks
}

interface TimelineProps {
  blocks: Array<{ session: WorkSession; start: number; end: number }>
  currentId: string
  view: View
  colorOf: (session: WorkSession) => string
  trackRef: RefObject<HTMLDivElement | null>
  children: ReactNode
}

function Timeline({ blocks, currentId, view, colorOf, trackRef, children }: TimelineProps) {
  return (
    <div className="pb-5 select-none">
      <div className="relative h-16 px-2 rounded-[10px] bg-obs-950 border border-obs-500">
        <div ref={trackRef} className="relative h-full">
          {ticksOf(view).map((ms) => (
            <span
              key={ms}
              className="absolute inset-y-0 w-px bg-obs-500"
              style={{ left: `${percentOf(ms, view)}%` }}
            >
              <span className="absolute top-full mt-1.5 -translate-x-1/2 text-[11px] tabular-nums text-steel-muted">
                {timeOf(ms)}
              </span>
            </span>
          ))}
          {blocks.map(({ session, start, end }) => {
            // A time still being typed may lie outside the view
            const left = clamp(percentOf(start, view), { min: 0, max: 100 })
            const right = clamp(percentOf(end, view), { min: 0, max: 100 })
            return (
              <div
                key={session.id}
                className={`absolute inset-y-2 rounded-[6px] ${session.id === currentId ? '' : 'opacity-30'}`}
                style={{
                  left: `${left}%`,
                  width: `${right - left}%`,
                  backgroundColor: colorOf(session),
                }}
              />
            )
          })}
          {children}
        </div>
      </div>
    </div>
  )
}

interface HandleProps {
  label: string
  value: number
  view: View
  limits: Limits
  msFromPointer: (clientX: number) => number
  onChange: (ms: number) => void
}

function Handle({ label, value, view, limits, msFromPointer, onChange }: HandleProps) {
  const [dragging, setDragging] = useState(false)

  function onKeyDown(e: ReactKeyboardEvent) {
    const step = (e.shiftKey ? 5 : 1) * MINUTE_MS
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onChange(clamp(value - step, limits))
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') onChange(clamp(value + step, limits))
    else return
    e.preventDefault()
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={`${label} time`}
      aria-valuemin={limits.min}
      aria-valuemax={limits.max}
      aria-valuenow={value}
      aria-valuetext={timeOf(value)}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        setDragging(true)
      }}
      onPointerMove={(e) => {
        if (dragging) onChange(clamp(msFromPointer(e.clientX), limits))
      }}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => setDragging(false)}
      className="group absolute inset-y-0 w-5 -ml-2.5 flex items-center justify-center cursor-ew-resize touch-none outline-hidden"
      style={{ left: `${clamp(percentOf(value, view), { min: 0, max: 100 })}%` }}
    >
      <span
        className={`w-1.5 h-[calc(100%-0.375rem)] rounded-full ring-2 ring-obs-950 transition-colors ${
          dragging
            ? 'bg-copper-bright'
            : 'bg-steel-primary group-hover:bg-copper-bright group-focus-visible:bg-copper-bright'
        }`}
      />
    </div>
  )
}

/** Nothing for changes under a minute, which the displayed times do not show either. */
function Delta({ ms }: { ms: number }) {
  if (Math.abs(ms) < MINUTE_MS / 2) return null
  return (
    <span className="text-xs tabular-nums text-copper-bright">
      {ms > 0 ? '+' : '−'}
      {formatHours(Math.abs(ms) / 1000)}
    </span>
  )
}

function NeighborRow(props: {
  label: string
  name: string
  color: string
  times: string
  delta: number
}) {
  return (
    <div className="flex items-center gap-2 py-2.5">
      <dt className="w-12 shrink-0 text-steel-muted">{props.label}</dt>
      <dd className="flex-1 min-w-0 flex items-center gap-2">
        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: props.color }} />
        <span className="flex-1 truncate text-steel-secondary">{props.name}</span>
        <Delta ms={props.delta} />
        <span className="tabular-nums text-steel-secondary">{props.times}</span>
      </dd>
    </div>
  )
}
