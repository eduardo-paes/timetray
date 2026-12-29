import { useEffect, useRef, useState } from 'react'
import { Circle, RotateCcw } from 'lucide-react'
import { WorkSession, elapsedSeconds } from '../../../domain/session/WorkSession'
import { Task } from '../../../domain/task/Task'
import { formatHours } from '../../../shared/duration'
import { formatTime } from '../../../shared/utils'
import { useAppStore } from '../../../app/store/appStore'
import { SessionResizeModal } from '../SessionResize/SessionResizeModal'
import { SessionTimeChange } from '../SessionResize/resizeSession'

interface Props {
  sessions: WorkSession[]
  tasks: Task[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  onUpdateSession: (
    id: string,
    data: { description?: string | null; taskId?: string },
  ) => Promise<void>
  onDeleteSession: (id: string) => Promise<void>
  onResumeSession: (id: string) => Promise<void>
  onResizeSessions: (changes: SessionTimeChange[]) => Promise<void>
}

export function SessionTimeline({
  sessions,
  tasks,
  selectedId,
  onSelect,
  onUpdateSession,
  onDeleteSession,
  onResumeSession,
  onResizeSessions,
}: Props) {
  const taskMap = new Map(tasks.map((t) => [t.id, t]))
  const activeSession = useAppStore((s) => s.activeSession)
  const selectedDate = useAppStore((s) => s.selectedDate)
  const selectedRef = useRef<HTMLDivElement>(null)
  const [saving, setSaving] = useState(false)
  const [resizingId, setResizingId] = useState<string | null>(null)

  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selectedId])

  if (sessions.length === 0) {
    return <p className="px-1 text-steel-muted text-xs">None on this day.</p>
  }

  async function handleSave(id: string, taskId: string, description: string) {
    setSaving(true)
    try {
      await onUpdateSession(id, {
        taskId,
        description: description.trim() || null,
      })
      onSelect(null)
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(id: string) {
    setSaving(true)
    try {
      await onDeleteSession(id)
      onSelect(null)
    } finally {
      setSaving(false)
    }
  }

  async function handleResume(id: string) {
    setSaving(true)
    try {
      await onResumeSession(id)
      onSelect(null)
    } finally {
      setSaving(false)
    }
  }

  async function handleResize(changes: SessionTimeChange[]) {
    await onResizeSessions(changes)
    onSelect(null)
  }

  return (
    <div className="space-y-1 overflow-y-auto">
      {[...sessions].reverse().map((session) => {
        const task = taskMap.get(session.taskId)
        const isActive = session.id === activeSession?.id
        const isSelected = session.id === selectedId
        const canResume = !isActive && !!task?.enabled
        const toggleEdit = () => onSelect(isSelected ? null : session.id)

        return (
          <div
            key={session.id}
            ref={isSelected ? selectedRef : undefined}
            className="session-card rounded-[8px]"
          >
            {/* Row header — a div so the Resume button can nest without invalid button-in-button */}
            <div
              role="button"
              tabIndex={0}
              aria-expanded={isSelected}
              onClick={toggleEdit}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  toggleEdit()
                }
              }}
              className={`group w-full flex items-center gap-2 px-2.5 py-2 text-xs transition-colors text-left rounded-[8px] cursor-pointer ${
                isActive
                  ? 'bg-copper/8 border border-copper/30'
                  : isSelected
                    ? 'bg-obs-700 border border-obs-500'
                    : 'bg-obs-800/50 hover:bg-obs-800 border border-transparent'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: task?.color ?? '#7B8794' }}
              />
              <div className="flex-1 min-w-0">
                <div className="text-steel-primary truncate font-medium">
                  {task?.name ?? 'Unknown'}
                </div>
                <div className="text-steel-muted text-[11px] tabular-nums">
                  {formatTime(session.startedAt)}
                  {session.endedAt ? ` – ${formatTime(session.endedAt)}` : ' – now'}
                </div>
                {session.description && !isSelected && (
                  <div className="text-steel-secondary text-[11px] truncate mt-0.5">
                    {session.description}
                  </div>
                )}
              </div>
              {canResume && (
                <button
                  type="button"
                  title="Resume"
                  aria-label="Resume"
                  disabled={saving}
                  onClick={(e) => {
                    e.stopPropagation()
                    handleResume(session.id)
                  }}
                  className="p-1 -my-1 rounded-[6px] text-steel-disabled hover:text-copper-bright hover:bg-copper/10 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity shrink-0 disabled:pointer-events-none"
                >
                  <RotateCcw size={13} />
                </button>
              )}
              <span className="text-steel-secondary tabular-nums text-xs shrink-0">
                {formatHours(elapsedSeconds(session))}
              </span>
              {isActive && (
                <Circle
                  size={8}
                  className="text-copper animate-pulse fill-current stroke-0 shrink-0"
                />
              )}
            </div>

            <div
              inert={!isSelected}
              className={`session-card-edit-form grid transition-[grid-template-rows] duration-200 ease-in-out ${
                isSelected ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
              }`}
            >
              <div className="overflow-hidden">
                <div
                  className={`bg-obs-700 border border-obs-500 px-2.5 py-2.5 space-y-2 rounded-[6px] mt-1 transition-opacity duration-150 ${
                    isSelected ? 'opacity-100' : 'opacity-0'
                  }`}
                >
                  {/* The key drops unsaved changes whenever the form opens or closes */}
                  <SessionForm
                    key={String(isSelected)}
                    session={session}
                    tasks={tasks.filter((t) => t.enabled || t.id === session.taskId)}
                    isSaving={saving}
                    onSave={(taskId, description) => handleSave(session.id, taskId, description)}
                    onCancel={() => onSelect(null)}
                    onDelete={isActive ? undefined : () => handleDelete(session.id)}
                    onResize={() => setResizingId(session.id)}
                  />
                </div>
              </div>
            </div>
          </div>
        )
      })}

      {resizingId && (
        <SessionResizeModal
          sessions={sessions}
          sessionId={resizingId}
          selectedDate={selectedDate}
          tasks={tasks}
          onSave={handleResize}
          onClose={() => setResizingId(null)}
        />
      )}
    </div>
  )
}

interface SessionFormProps {
  session: WorkSession
  tasks: Task[]
  isSaving: boolean
  onSave: (taskId: string, description: string) => void
  onCancel: () => void
  onDelete?: () => void
  onResize: () => void
}

function SessionForm({ session, tasks, isSaving, onSave, onCancel, ...actions }: SessionFormProps) {
  const [taskId, setTaskId] = useState(session.taskId)
  const [description, setDescription] = useState(session.description ?? '')
  const labelCls = 'text-[11px] text-steel-muted block mb-1'
  const fieldCls =
    'w-full bg-obs-800 border border-obs-500 text-steel-secondary text-xs rounded-[6px] px-2 py-1 focus:outline-hidden focus:border-copper/60'

  return (
    <>
      <label className="block">
        <span className={labelCls}>Task</span>
        <select value={taskId} onChange={(e) => setTaskId(e.target.value)} className={fieldCls}>
          {tasks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className={labelCls}>Note</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Add a note…"
          rows={2}
          className={`${fieldCls} resize-none placeholder:text-steel-muted`}
        />
      </label>
      <div className="flex items-center gap-3 text-[11px]">
        {actions.onDelete && (
          <button
            onClick={actions.onDelete}
            disabled={isSaving}
            className="text-red-400/80 hover:text-red-400 transition-colors disabled:opacity-40"
          >
            Delete
          </button>
        )}
        <button
          onClick={actions.onResize}
          disabled={isSaving}
          className="text-steel-muted hover:text-steel-primary transition-colors disabled:opacity-40"
        >
          Edit time
        </button>
        <button
          onClick={onCancel}
          disabled={isSaving}
          className="ml-auto text-steel-muted hover:text-steel-primary transition-colors disabled:opacity-40"
        >
          Cancel
        </button>
        <button
          onClick={() => onSave(taskId, description)}
          disabled={isSaving}
          className="px-2 py-1 bg-copper/20 border border-copper/40 text-copper-bright hover:bg-copper/30 rounded-[6px] transition-colors disabled:opacity-40"
        >
          Save
        </button>
      </div>
    </>
  )
}
