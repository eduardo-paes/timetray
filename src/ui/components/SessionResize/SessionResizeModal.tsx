import { KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { WorkSession } from '../../../domain/session/WorkSession'
import { Task } from '../../../domain/task/Task'
import { formatDuration, formatTime } from '../../../shared/utils'
import {
  SessionTimeChange,
  buildChanges,
  buildResizeContext,
  clamp,
  endLimits,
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

const timeOf = (ms: number) => formatTime(new Date(ms).toISOString())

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
  const [draftStart, setDraftStart] = useState(ctx?.current.start ?? 0)
  const [draftEnd, setDraftEnd] = useState(ctx?.current.end ?? 0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const trackRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  if (!ctx) return null

  const taskMap = new Map(tasks.map((t) => [t.id, t]))
  const windowStart = ctx.windowStart
  const span = ctx.windowEnd - windowStart
  const pct = (ms: number) => ((ms - windowStart) / span) * 100
  const { prevEnd, nextStart } = resolveNeighbors(ctx, draftStart, draftEnd)
  const changes = buildChanges(ctx, draftStart, draftEnd)

  function msFromPointer(clientX: number): number {
    const rect = trackRef.current!.getBoundingClientRect()
    const ratio = (clientX - rect.left) / rect.width
    return Math.round((windowStart + ratio * span) / MINUTE_MS) * MINUTE_MS
  }

  async function handleSave() {
    setSaving(true)
    setError(null)
    try {
      await onSave(changes)
      onClose()
    } catch (e) {
      setError(String(e))
      setSaving(false)
    }
  }

  const rows: Array<{ session: WorkSession; start: number; end: number; isCurrent: boolean }> = []
  if (ctx.prev) {
    rows.push({ session: ctx.prev.session, start: ctx.prev.start, end: prevEnd!, isCurrent: false })
  }
  rows.push({ session: ctx.current.session, start: draftStart, end: draftEnd, isCurrent: true })
  if (ctx.next) {
    rows.push({ session: ctx.next.session, start: nextStart!, end: ctx.next.end, isCurrent: false })
  }

  return (
    <div
      className="fixed inset-0 bg-obs-950/80 flex items-center justify-center z-50 p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-obs-800 border border-obs-500 rounded-[12px] w-[28rem] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-steel-primary">Resize Session</h3>
          <button
            onClick={onClose}
            className="text-steel-disabled hover:text-steel-secondary transition-colors"
          >
            <X size={14} />
          </button>
        </div>

        {/* Timeline */}
        <div className="pt-5 pb-1 px-2">
          <div ref={trackRef} className="relative h-8 bg-obs-900 rounded-[6px] select-none">
            {rows.map(({ session, start, end, isCurrent }) => (
              <div
                key={session.id}
                className={`absolute top-1 bottom-1 rounded-[4px] ${isCurrent ? '' : 'opacity-35'}`}
                style={{
                  left: `${pct(start)}%`,
                  width: `${pct(end) - pct(start)}%`,
                  backgroundColor: taskMap.get(session.taskId)?.color ?? '#7B8794',
                }}
              />
            ))}

            <Handle
              label="Start"
              value={draftStart}
              position={pct(draftStart)}
              timeLabelSide="top"
              limits={startLimits(ctx, draftEnd)}
              msFromPointer={msFromPointer}
              onChange={setDraftStart}
            />
            {!ctx.isCurrentActive && (
              <Handle
                label="End"
                value={draftEnd}
                position={pct(draftEnd)}
                timeLabelSide="bottom"
                limits={endLimits(ctx, draftStart)}
                msFromPointer={msFromPointer}
                onChange={setDraftEnd}
              />
            )}
          </div>
          <div className="flex justify-between mt-5 text-[9px] text-steel-disabled font-mono tabular-nums">
            <span>{timeOf(ctx.windowStart)}</span>
            <span>{timeOf(ctx.windowEnd)}</span>
          </div>
        </div>

        {/* Resulting sessions */}
        <div className="space-y-1">
          {rows.map(({ session, start, end, isCurrent }) => (
            <SessionRow
              key={session.id}
              task={taskMap.get(session.taskId)}
              session={session}
              start={start}
              end={end}
              isCurrent={isCurrent}
            />
          ))}
        </div>

        {error && <p className="text-[11px] text-red-400">{error}</p>}

        <div className="flex justify-end gap-1.5">
          <button
            onClick={onClose}
            disabled={saving}
            className="px-2 py-1 text-[10px] text-steel-muted hover:text-steel-primary transition-colors disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving || changes.length === 0}
            className="px-2 py-1 text-[10px] bg-copper/20 border border-copper/40 text-copper-bright hover:bg-copper/30 rounded-[6px] transition-colors disabled:opacity-40"
          >
            {saving ? '…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}

function Handle({
  label,
  value,
  position,
  timeLabelSide,
  limits,
  msFromPointer,
  onChange,
}: {
  label: string
  value: number
  position: number
  timeLabelSide: 'top' | 'bottom'
  limits: { min: number; max: number }
  msFromPointer: (clientX: number) => number
  onChange: (ms: number) => void
}) {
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
      className="group absolute -top-1 -bottom-1 w-3 -ml-1.5 flex justify-center cursor-ew-resize touch-none focus:outline-none"
      style={{ left: `${position}%` }}
    >
      <div
        className={`w-1 h-full rounded-full transition-colors ${
          dragging
            ? 'bg-copper-bright'
            : 'bg-steel-secondary group-hover:bg-copper-bright group-focus-visible:bg-copper-bright'
        }`}
      />
      <span
        className={`absolute ${timeLabelSide === 'top' ? '-top-5' : '-bottom-5'} text-[10px] font-mono tabular-nums whitespace-nowrap ${
          dragging ? 'text-copper-bright' : 'text-steel-secondary'
        }`}
      >
        {timeOf(value)}
      </span>
    </div>
  )
}

function SessionRow({
  task,
  session,
  start,
  end,
  isCurrent,
}: {
  task: Task | undefined
  session: WorkSession
  start: number
  end: number
  isCurrent: boolean
}) {
  const isOpen = session.endedAt === null
  const changed =
    start !== new Date(session.startedAt).getTime() ||
    (!isOpen && end !== new Date(session.endedAt!).getTime())

  return (
    <div
      className={`flex items-center gap-2 px-2.5 py-1.5 text-xs rounded-[8px] border ${
        isCurrent ? 'bg-obs-700 border-obs-500' : 'border-transparent'
      }`}
    >
      <span
        className="w-2 h-2 rounded-full flex-shrink-0"
        style={{ backgroundColor: task?.color ?? '#7B8794' }}
      />
      <span
        className={`flex-1 min-w-0 truncate ${
          isCurrent ? 'text-steel-secondary font-medium' : 'text-steel-muted'
        }`}
      >
        {task?.name ?? 'Unknown'}
      </span>
      <span
        className={`text-[10px] font-mono tabular-nums ${
          changed ? 'text-copper-bright' : 'text-steel-disabled'
        }`}
      >
        {timeOf(start)} – {isOpen ? 'now' : timeOf(end)}
      </span>
      <span className="w-14 text-right text-steel-muted font-mono tabular-nums text-[11px] flex-shrink-0">
        {formatDuration(Math.floor((end - start) / 1000))}
      </span>
    </div>
  )
}
