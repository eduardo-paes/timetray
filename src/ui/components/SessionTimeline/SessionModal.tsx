import { useEffect, useRef, useState } from 'react'
import { Clock, RotateCcw, Ticket, Trash2, X } from 'lucide-react'
import { WorkSession } from '../../../domain/session/WorkSession'
import { Task } from '../../../domain/task/Task'
import { TimesheetRules } from '../../../domain/timesheet/Timesheet'
import { joinNote, projectOf, splitNote } from '../../../domain/session/SessionNote'
import { formatHours } from '../../../shared/duration'
import { formatTime } from '../../../shared/utils'
import { AssignedTickets } from '../../hooks/useAssignedTickets'
import { TicketPicker } from '../TicketPicker/TicketPicker'
import { TimeEditor } from '../SessionResize/TimeEditor'
import { useTimeDraft } from '../SessionResize/useTimeDraft'
import {
  ResizeContext,
  SessionTimeChange,
  buildResizeContext,
} from '../SessionResize/resizeSession'

const NO_COLOR = '#7B8794'

interface Props {
  session: WorkSession
  /** The day's sessions, so the times can move against their neighbours. */
  sessions: WorkSession[]
  date: string
  tasks: Task[]
  isActive: boolean
  rules: TimesheetRules | null
  tickets: AssignedTickets | null
  onSave: (taskId: string, description: string | null, tickets: string[]) => Promise<void>
  onDelete?: () => Promise<void>
  onResume?: () => Promise<void>
  onResize: (changes: SessionTimeChange[]) => Promise<void>
  lookupTicket: (key: string) => Promise<string | null>
  onClose: () => void
}

export function SessionModal(props: Props) {
  // Frozen at open so the timeline and the active session's "now" don't shift mid-drag
  const [ctx] = useState(() =>
    buildResizeContext(props.sessions, props.session.id, props.date, Date.now()),
  )
  return ctx && <SessionDialog {...props} ctx={ctx} />
}

function SessionDialog(props: Props & { ctx: ResizeContext }) {
  const { session, tasks, rules, tickets, onClose } = props
  const draft = useTimeDraft(props.ctx, props.date, tasks)
  const projects = [
    ...new Set([
      ...(rules?.ticketProjects ?? []),
      ...(tickets?.issues ?? []).map((i) => projectOf(i.key)),
    ]),
  ]
  const initial = splitNote(session.description, projects)
  const [taskId, setTaskId] = useState(session.taskId)
  const [picked, setPicked] = useState(initial.tickets)
  const [note, setNote] = useState(initial.note)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)

  const task = tasks.find((t) => t.id === taskId)
  const color = task?.color ?? NO_COLOR
  const needsTicket = rules?.tasks[taskId]?.kind === 'ask'
  const showTickets = needsTicket || picked.length > 0
  const choices = tasks.filter((t) => t.enabled || t.id === session.taskId)

  useEffect(() => {
    dialogRef.current?.focus()
    function onKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  async function save() {
    if (!draft.isValid) return
    if (draft.changes.length > 0) await props.onResize(draft.changes)
    await props.onSave(taskId, joinNote(picked, note), picked)
  }

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <div
      className="session-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-obs-950/75 backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Session of ${task?.name ?? 'Unknown'}`}
        tabIndex={-1}
        className="session-modal relative w-full max-w-[52rem] rounded-[16px] border border-obs-500 bg-obs-900 shadow-2xl outline-hidden"
        style={{
          backgroundImage: `radial-gradient(120% 90% at 0% 0%, color-mix(in srgb, ${color} 16%, transparent), transparent 60%)`,
        }}
      >
        <header className="flex items-start gap-3 px-6 pt-5 pb-4">
          <span
            className={`w-3 h-3 mt-2 rounded-full shrink-0 ${props.isActive ? 'animate-pulse' : ''}`}
            style={{ backgroundColor: color, boxShadow: `0 0 0 4px ${color}26` }}
          />
          <div className="flex-1 min-w-0">
            <h3 className="text-xl font-semibold tracking-tight text-steel-primary truncate">
              {task?.name ?? 'Unknown'}
            </h3>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-steel-secondary tabular-nums">
              <Clock size={13} className="text-steel-muted" />
              {formatTime(new Date(draft.start).toISOString())} –{' '}
              {props.ctx.isCurrentActive ? 'now' : formatTime(new Date(draft.end).toISOString())}
              <span className="text-steel-muted">
                · {formatHours((draft.end - draft.start) / 1000)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 -mr-1.5 rounded-[8px] text-steel-muted hover:text-steel-primary hover:bg-steel-primary/8 transition-colors"
          >
            <X size={16} />
          </button>
        </header>

        <div className="grid md:grid-cols-2 gap-x-8 gap-y-5 px-6 pb-5">
          <section aria-label="Time">
            <div className="mb-2 flex items-center text-[11px] uppercase tracking-wider text-steel-muted">
              Time
              {draft.isEdited && (
                <button
                  type="button"
                  onClick={draft.reset}
                  disabled={busy}
                  className="ml-auto normal-case tracking-normal text-steel-muted hover:text-steel-primary transition-colors"
                >
                  Reset
                </button>
              )}
            </div>
            <TimeEditor draft={draft} tasks={tasks} />
          </section>

          <div className="space-y-5 min-w-0">
            <fieldset>
              <legend className="mb-2 text-[11px] uppercase tracking-wider text-steel-muted">
                Task
              </legend>
              <div className="flex flex-wrap gap-1.5">
                {choices.map((t) => {
                  const isPicked = t.id === taskId
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={isPicked}
                      onClick={() => setTaskId(t.id)}
                      className={`flex items-center gap-2 max-w-52 px-3 py-1.5 rounded-full text-sm border transition-all duration-150 active:scale-95 ${
                        isPicked
                          ? 'text-steel-primary'
                          : 'bg-obs-800 border-obs-500 text-steel-secondary hover:text-steel-primary hover:border-steel-disabled'
                      }`}
                      style={
                        isPicked
                          ? {
                              borderColor: `color-mix(in srgb, ${t.color ?? NO_COLOR} 55%, transparent)`,
                              backgroundColor: `color-mix(in srgb, ${t.color ?? NO_COLOR} 16%, transparent)`,
                            }
                          : undefined
                      }
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: t.color ?? NO_COLOR }}
                      />
                      <span className="truncate">{t.name}</span>
                    </button>
                  )
                })}
              </div>
            </fieldset>

            {showTickets && (
              <div className="session-modal-section">
                <div className="mb-2 flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-steel-muted">
                  <Ticket size={12} />
                  Jira tickets
                  {needsTicket && picked.length === 0 && (
                    <span className="ml-auto normal-case tracking-normal text-copper">
                      This task needs a ticket
                    </span>
                  )}
                </div>
                <TicketPicker
                  selected={picked}
                  onChange={setPicked}
                  issues={tickets?.issues ?? (tickets ? [] : null)}
                  error={
                    tickets?.isConnected === false
                      ? 'Jira is not connected.'
                      : (tickets?.error ?? null)
                  }
                  lookup={props.lookupTicket}
                  disabled={busy}
                />
                {picked.length > 1 && (
                  <p className="mt-1.5 text-xs text-steel-muted">
                    The time is split evenly between the {picked.length} tickets.
                  </p>
                )}
              </div>
            )}

            <label className="block">
              <span className="mb-2 block text-[11px] uppercase tracking-wider text-steel-muted">
                Note
              </span>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault()
                    run(save)
                  }
                }}
                placeholder="What did you work on?"
                rows={3}
                className="w-full resize-none px-3 py-2 rounded-[10px] border border-obs-500 bg-obs-800 text-sm text-steel-primary placeholder:text-steel-muted outline-hidden focus:border-copper/60 transition-colors"
              />
            </label>
          </div>
          {error && <p className="md:col-span-2 text-xs text-red-400">{error}</p>}
        </div>

        <footer className="flex items-center gap-2 px-6 py-3.5 border-t border-steel-primary/8 bg-obs-950/40 rounded-b-[16px]">
          {props.onDelete && (
            <button
              type="button"
              onClick={() => run(props.onDelete!)}
              disabled={busy}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-xs text-red-400/80 hover:text-red-400 hover:bg-red-400/10 transition-colors disabled:opacity-40"
            >
              <Trash2 size={13} />
              Delete
            </button>
          )}
          {props.onResume && (
            <button
              type="button"
              onClick={() => run(props.onResume!)}
              disabled={busy}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-xs text-steel-secondary hover:text-copper-bright hover:bg-copper/10 transition-colors disabled:opacity-40"
            >
              <RotateCcw size={13} />
              Resume
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="ml-auto px-3 py-1.5 rounded-[8px] text-sm text-steel-muted hover:text-steel-primary transition-colors disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => run(save)}
            disabled={busy || !draft.isValid}
            className="px-4 py-1.5 rounded-[8px] text-sm font-medium bg-copper text-obs-950 hover:bg-copper-bright active:scale-95 transition disabled:opacity-40"
          >
            Save
          </button>
        </footer>
      </div>
    </div>
  )
}
