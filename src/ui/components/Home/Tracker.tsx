import { useState } from 'react'
import { PencilLine, RotateCcw, Square } from 'lucide-react'
import { WorkSession } from '../../../domain/session/WorkSession'
import { Task } from '../../../domain/task/Task'
import { formatDurationShort, formatTime } from '../../../shared/utils'

const DEFAULT_COLOR = '#C87A2B'

interface Props {
  tasks: Task[]
  activeSession: WorkSession | null
  elapsed: number
  /** Offered with one click while nothing is tracked. */
  lastSession: WorkSession | null
  onSwitch: (taskId: string) => void
  onStop: () => void
  onResume: (sessionId: string) => void
  onChangeNote: (sessionId: string, note: string | null) => Promise<void>
}

export function Tracker(props: Props) {
  const { tasks, activeSession, elapsed, lastSession } = props
  const activeTask = tasks.find((t) => t.id === activeSession?.taskId)
  const lastTask = tasks.find((t) => t.id === lastSession?.taskId && t.enabled)
  const color = activeTask?.color ?? DEFAULT_COLOR

  return (
    <section
      className="@container shrink-0 rounded-[14px] border bg-obs-900 overflow-hidden transition-colors duration-500"
      style={
        activeSession
          ? {
              borderColor: `color-mix(in srgb, ${color} 35%, transparent)`,
              backgroundImage: `radial-gradient(120% 160% at 0% 0%, color-mix(in srgb, ${color} 20%, transparent), transparent 65%)`,
            }
          : { borderColor: 'var(--color-obs-500)' }
      }
    >
      <div className="flex items-center justify-between gap-6 px-6 pt-5 pb-4">
        <div className="min-w-0 flex-1">
          {activeSession ? (
            <>
              <div className="flex items-center gap-2 text-xs text-steel-secondary">
                <span
                  className="w-2 h-2 rounded-full animate-pulse shrink-0"
                  style={{ backgroundColor: color }}
                />
                Tracking since {formatTime(activeSession.startedAt)}
              </div>
              <h2 className="mt-1 text-2xl font-semibold tracking-tight text-steel-primary truncate">
                {activeTask?.name ?? 'Unknown'}
              </h2>
              <NoteInput
                key={`${activeSession.id}:${activeSession.description ?? ''}`}
                note={activeSession.description}
                onSave={(note) => props.onChangeNote(activeSession.id, note)}
              />
            </>
          ) : (
            <>
              <h2 className="text-2xl font-semibold tracking-tight text-steel-primary">
                Ready when you are
              </h2>
              <p className="mt-1 text-sm text-steel-muted">Pick a task to start the timer.</p>
            </>
          )}
        </div>

        {activeSession ? (
          <div className="flex items-center gap-3 @xl:gap-5 shrink-0">
            <div
              role="timer"
              className="text-3xl @xl:text-5xl font-mono font-bold tabular-nums tracking-tight text-steel-primary"
            >
              {formatDurationShort(elapsed)}
            </div>
            <button
              onClick={props.onStop}
              aria-label="Stop tracking"
              title="Stop tracking"
              className="w-10 h-10 @xl:w-12 @xl:h-12 rounded-full flex items-center justify-center bg-steel-primary text-obs-950 hover:bg-copper-bright active:scale-95 transition"
            >
              <Square size={16} className="fill-current" />
            </button>
          </div>
        ) : (
          lastSession &&
          lastTask && (
            <button
              onClick={() => props.onResume(lastSession.id)}
              className="flex items-center gap-3 max-w-[50%] px-4 py-2.5 rounded-[10px] text-left bg-copper hover:bg-copper-bright text-obs-950 transition-colors"
            >
              <RotateCcw size={16} className="shrink-0" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold truncate">
                  Continue {lastTask.name}
                </span>
                {lastSession.description && (
                  <span className="block text-xs truncate">{lastSession.description}</span>
                )}
              </span>
            </button>
          )
        )}
      </div>

      <div
        role="group"
        aria-label="Switch task"
        className="flex flex-wrap gap-2 px-6 py-3 border-t border-steel-primary/8 bg-obs-950/40"
      >
        {tasks
          .filter((t) => t.enabled)
          .map((task) => {
            const isActive = task.id === activeSession?.taskId
            return (
              <button
                key={task.id}
                onClick={() => !isActive && props.onSwitch(task.id)}
                aria-pressed={isActive}
                className={`flex items-center gap-2 max-w-56 px-3 py-1.5 rounded-full text-sm border transition-colors ${
                  isActive
                    ? 'bg-steel-primary/10 border-steel-primary/25 text-steel-primary cursor-default'
                    : 'bg-obs-800 border-obs-500 text-steel-secondary hover:text-steel-primary hover:border-steel-disabled'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: task.color ?? DEFAULT_COLOR }}
                />
                <span className="truncate">{task.name}</span>
              </button>
            )
          })}
        {tasks.every((t) => !t.enabled) && (
          <p className="text-xs text-steel-muted">Create a task in the sidebar first.</p>
        )}
      </div>
    </section>
  )
}

function NoteInput(props: { note: string | null; onSave: (note: string | null) => Promise<void> }) {
  const saved = props.note ?? ''
  const [draft, setDraft] = useState(saved)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    const note = draft.trim()
    if (note === saved) return
    try {
      await props.onSave(note || null)
    } catch (e) {
      setError(`Note not saved: ${e}`)
    }
  }

  return (
    <>
      <label className="mt-1.5 -ml-2 flex items-center gap-2 max-w-md px-2 py-1 rounded-[6px] text-steel-muted hover:bg-steel-primary/5 focus-within:bg-steel-primary/8 focus-within:text-steel-secondary transition-colors">
        <PencilLine size={13} className="shrink-0" />
        <input
          aria-label="Note"
          value={draft}
          placeholder="What are you working on?"
          onChange={(e) => {
            setDraft(e.target.value)
            setError(null)
          }}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') setDraft(saved)
          }}
          className="flex-1 min-w-0 text-ellipsis bg-transparent text-sm text-steel-secondary placeholder:text-steel-muted focus:text-steel-primary outline-hidden"
        />
      </label>
      {error && <p className="mt-1 text-xs text-red-400">{error}</p>}
    </>
  )
}
