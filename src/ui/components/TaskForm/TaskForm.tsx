import { CSSProperties, FormEvent, useCallback, useEffect, useState } from 'react'
import { Ban, Layers, MessageSquareMore, Ticket, X } from 'lucide-react'
import { Task } from '../../../domain/task/Task'
import { TaskRule, TimesheetRules } from '../../../domain/timesheet/Timesheet'
import { useServices } from '../../../app/providers/AppProvider'
import { useAppStore } from '../../../app/store/appStore'
import { useAssignedTickets } from '../../hooks/useAssignedTickets'
import { TicketPicker } from '../TicketPicker/TicketPicker'

const PRESET_COLORS = [
  '#E05C5C',
  '#E0844A',
  '#D4A843',
  '#4CAF85',
  '#4AABB5',
  '#4E7EFF',
  '#8B6FD8',
  '#D46FAA',
  '#7B8794',
  '#C87A2B',
  '#C75A52',
  '#4E9EE0',
]

const MAX_NAME = 40

export interface TaskData {
  name: string
  color: string
}

interface Props {
  initial?: Task
  /** The general ticket is passed only when it was changed: it is shared by every task. */
  onSave: (data: TaskData, rule: TaskRule, generalKey?: string) => Promise<void>
  onCancel: () => void
}

export function TaskForm({ initial, onSave, onCancel }: Props) {
  const { timesheetService, jiraClient } = useServices()
  const tasks = useAppStore((s) => s.tasks)
  const tickets = useAssignedTickets()
  const [rules, setRules] = useState<TimesheetRules | null>(null)
  const [name, setName] = useState(initial?.name ?? '')
  const [color, setColor] = useState(initial?.color ?? PRESET_COLORS[5])
  // Null until the saved rule is read, so it never overwrites what the user picked
  const [rule, setRule] = useState<TaskRule | null>(null)
  const [generalKey, setGeneralKey] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const lookup = useCallback((key: string) => jiraClient.getIssueSummary(key), [jiraClient])

  useEffect(() => {
    let isStale = false
    timesheetService.getRules(tasks).then((loaded) => {
      if (isStale) return
      setRules(loaded)
      setRule((r) => r ?? (initial && loaded.tasks[initial.id]) ?? { kind: 'general' })
      setGeneralKey((k) => k ?? loaded.generalKey)
    })
    return () => {
      isStale = true
    }
  }, [timesheetService, tasks, initial])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onCancel])

  const shown = rule ?? { kind: 'general' }
  const general = generalKey ?? ''
  const needsTicket =
    (shown.kind === 'issue' && !shown.issueKey) || (shown.kind === 'general' && !general)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError('Give the task a name.')
    if (needsTicket) {
      return setError(
        shown.kind === 'general'
          ? 'Pick the general ticket.'
          : 'Pick the ticket this task logs to.',
      )
    }
    setSaving(true)
    setError(null)
    try {
      await onSave(
        { name: name.trim(), color },
        shown,
        general !== rules?.generalKey ? general : undefined,
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setSaving(false)
    }
  }

  const options: Array<{
    kind: TaskRule['kind']
    label: string
    hint: string
    icon: typeof Ticket
  }> = [
    {
      kind: 'general',
      label: 'General ticket',
      hint: general ? `Goes to ${general}` : 'Shared by tasks without their own',
      icon: Layers,
    },
    { kind: 'issue', label: 'Its own ticket', hint: 'Always the same ticket', icon: Ticket },
    {
      kind: 'ask',
      label: 'Ask for a ticket',
      hint: 'Pick it on each session',
      icon: MessageSquareMore,
    },
    { kind: 'skip', label: 'Never log', hint: 'Kept out of Jira', icon: Ban },
  ]

  return (
    <div
      className="session-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-obs-950/75 backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onCancel()}
    >
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-label={initial ? 'Edit task' : 'New task'}
        className="session-modal relative w-full max-w-lg rounded-[16px] border border-obs-500 bg-obs-900 shadow-2xl"
        style={{
          backgroundImage: `radial-gradient(120% 90% at 0% 0%, color-mix(in srgb, ${color} 16%, transparent), transparent 60%)`,
        }}
      >
        <header className="flex items-start gap-3 px-6 pt-5 pb-4">
          <span
            className="w-3 h-3 mt-2 rounded-full shrink-0 transition-colors"
            style={{ backgroundColor: color, boxShadow: `0 0 0 4px ${color}26` }}
          />
          <div className="flex-1 min-w-0">
            <h3 className="text-xl font-semibold tracking-tight text-steel-primary truncate">
              {name.trim() || (initial ? initial.name : 'New task')}
            </h3>
            <p className="mt-0.5 text-sm text-steel-muted">{initial ? 'Edit task' : 'New task'}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close"
            className="p-1.5 -mr-1.5 rounded-[8px] text-steel-muted hover:text-steel-primary hover:bg-steel-primary/8 transition-colors"
          >
            <X size={16} />
          </button>
        </header>

        <div className="px-6 pb-5 space-y-5">
          <label className="block">
            <span className="mb-2 flex justify-between text-[11px] uppercase tracking-wider text-steel-muted">
              Name
              <span className="normal-case tracking-normal tabular-nums text-steel-disabled">
                {name.length}/{MAX_NAME}
              </span>
            </span>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setError(null)
              }}
              maxLength={MAX_NAME}
              placeholder="e.g. Code Review"
              autoFocus
              className="w-full px-3 py-2 rounded-[10px] border border-obs-500 bg-obs-800 text-sm text-steel-primary placeholder:text-steel-muted outline-hidden focus:border-copper/60 transition-colors"
            />
          </label>

          <fieldset>
            <legend className="mb-2 text-[11px] uppercase tracking-wider text-steel-muted">
              Color
            </legend>
            <div className="flex flex-wrap gap-2">
              {PRESET_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Color ${c}`}
                  aria-pressed={color === c}
                  onClick={() => setColor(c)}
                  className={`w-7 h-7 rounded-full transition-transform duration-150 hover:scale-110 ${
                    color === c ? 'scale-110 ring-2 ring-offset-2 ring-offset-obs-900' : ''
                  }`}
                  style={{ backgroundColor: c, '--tw-ring-color': c } as CSSProperties}
                />
              ))}
            </div>
          </fieldset>

          <fieldset disabled={!rule}>
            <legend className="mb-2 flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-steel-muted">
              <Ticket size={12} />
              Jira
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {options.map(({ kind, label, hint, icon: Icon }) => {
                const isPicked = shown.kind === kind
                return (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={isPicked}
                    onClick={() => {
                      if (isPicked) return
                      setRule(kind === 'issue' ? { kind, issueKey: '' } : { kind })
                      setError(null)
                    }}
                    className={`flex items-start gap-2.5 p-3 rounded-[10px] border text-left transition-all duration-150 active:scale-[0.98] ${
                      isPicked
                        ? 'border-copper/50 bg-copper/10'
                        : 'border-obs-500 bg-obs-800 hover:border-steel-disabled'
                    }`}
                  >
                    <Icon
                      size={15}
                      className={`mt-0.5 shrink-0 ${isPicked ? 'text-copper-bright' : 'text-steel-muted'}`}
                    />
                    <span className="min-w-0">
                      <span
                        className={`block text-sm ${isPicked ? 'text-steel-primary' : 'text-steel-secondary'}`}
                      >
                        {label}
                      </span>
                      <span className="block text-xs text-steel-muted truncate">{hint}</span>
                    </span>
                  </button>
                )
              })}
            </div>
            {(shown.kind === 'issue' || shown.kind === 'general') && (
              <div className="session-modal-section mt-3">
                <TicketPicker
                  key={shown.kind}
                  single
                  selected={
                    shown.kind === 'issue'
                      ? shown.issueKey
                        ? [shown.issueKey]
                        : []
                      : general
                        ? [general]
                        : []
                  }
                  onChange={([key]) => {
                    if (shown.kind === 'issue') setRule({ kind: 'issue', issueKey: key ?? '' })
                    else setGeneralKey(key ?? '')
                    setError(null)
                  }}
                  issues={tickets?.issues ?? (tickets ? [] : null)}
                  error={
                    tickets?.isConnected === false
                      ? 'Jira is not connected.'
                      : (tickets?.error ?? null)
                  }
                  lookup={lookup}
                  disabled={saving}
                />
                {shown.kind === 'general' && (
                  <p className="mt-1.5 text-xs text-steel-muted">
                    Shared by every task set to the general ticket. Changing it changes theirs too.
                  </p>
                )}
              </div>
            )}
          </fieldset>

          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>

        <footer className="flex items-center justify-end gap-2 px-6 py-3.5 border-t border-steel-primary/8 bg-obs-950/40 rounded-b-[16px]">
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="px-3 py-1.5 rounded-[8px] text-sm text-steel-muted hover:text-steel-primary transition-colors disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !rule}
            className="px-4 py-1.5 rounded-[8px] text-sm font-medium bg-copper text-obs-950 hover:bg-copper-bright active:scale-95 transition disabled:opacity-40"
          >
            {saving ? 'Saving…' : initial ? 'Save' : 'Create'}
          </button>
        </footer>
      </form>
    </div>
  )
}
