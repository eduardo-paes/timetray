import { useState } from 'react'
import { Circle, RotateCcw } from 'lucide-react'
import { WorkSession, elapsedSeconds } from '../../../domain/session/WorkSession'
import { Task } from '../../../domain/task/Task'
import { formatDuration, formatTime } from '../../../shared/utils'
import { useTimer } from '../../hooks/useTimer'
import { useAppStore } from '../../../app/store/appStore'
import { SessionResizeModal } from '../SessionResize/SessionResizeModal'
import { SessionTimeChange } from '../SessionResize/resizeSession'

interface Props {
  sessions: WorkSession[]
  tasks: Task[]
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
  onUpdateSession,
  onDeleteSession,
  onResumeSession,
  onResizeSessions,
}: Props) {
  const taskMap = new Map(tasks.map((t) => [t.id, t]))
  const activeSession = useAppStore((s) => s.activeSession)
  const selectedDate = useAppStore((s) => s.selectedDate)
  const liveElapsed = useTimer()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draftTaskId, setDraftTaskId] = useState('')
  const [draftDescription, setDraftDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [resizingId, setResizingId] = useState<string | null>(null)

  if (sessions.length === 0) {
    return <p className="text-steel-muted text-xs text-center py-4">No sessions</p>
  }

  function openEdit(session: WorkSession) {
    setSelectedId(session.id)
    setDraftTaskId(session.taskId)
    setDraftDescription(session.description ?? '')
  }

  function closeEdit() {
    setSelectedId(null)
  }

  async function handleSave(id: string) {
    setSaving(true)
    try {
      await onUpdateSession(id, {
        taskId: draftTaskId,
        description: draftDescription.trim() || null,
      })
      setSelectedId(null)
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(id: string) {
    setSaving(true)
    try {
      await onDeleteSession(id)
      setSelectedId(null)
    } finally {
      setSaving(false)
    }
  }

  async function handleResume(id: string) {
    setSaving(true)
    try {
      await onResumeSession(id)
      setSelectedId(null)
    } finally {
      setSaving(false)
    }
  }

  async function handleResize(changes: SessionTimeChange[]) {
    await onResizeSessions(changes)
    setSelectedId(null)
  }

  const enabledTasks = tasks.filter((t) => t.enabled)
  const canResize = sessions.length > 1

  return (
    <div className="space-y-1 overflow-y-auto">
      {[...sessions].reverse().map((session) => {
        const task = taskMap.get(session.taskId)
        const isActive = session.id === activeSession?.id
        const secs = isActive ? liveElapsed : elapsedSeconds(session)
        const isSelected = session.id === selectedId
        const canResume = !isActive && !!task?.enabled
        const toggleEdit = () => (isSelected ? closeEdit() : openEdit(session))

        return (
          <div key={session.id} className="session-card rounded-[8px]">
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
                  ? 'bg-copper/[0.08] border border-copper/30'
                  : isSelected
                    ? 'bg-obs-700 border border-obs-500'
                    : 'bg-obs-800/50 hover:bg-obs-800 border border-transparent'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full flex-shrink-0"
                style={{ backgroundColor: task?.color ?? '#7B8794' }}
              />
              <div className="flex-1 min-w-0">
                <div className="text-steel-secondary truncate font-medium">
                  {task?.name ?? 'Unknown'}
                </div>
                <div className="text-steel-disabled text-[10px]">
                  {formatTime(session.startedAt)}
                  {session.endedAt ? ` – ${formatTime(session.endedAt)}` : ' – now'}
                </div>
                {session.description && !isSelected && (
                  <div className="text-steel-muted text-[10px] truncate mt-0.5 italic">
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
                  className="p-1 -my-1 rounded-[6px] text-steel-disabled hover:text-copper-bright hover:bg-copper/10 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity flex-shrink-0 disabled:pointer-events-none"
                >
                  <RotateCcw size={13} />
                </button>
              )}
              <span className="text-steel-muted font-mono tabular-nums text-[11px] flex-shrink-0">
                {formatDuration(secs)}
              </span>
              {isActive && (
                <Circle
                  size={8}
                  className="text-copper animate-pulse fill-current stroke-0 flex-shrink-0"
                />
              )}
            </div>

            <div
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
                  {/* Task selector */}
                  <div>
                    <label className="text-[9px] text-steel-disabled uppercase tracking-widest block mb-1">
                      Task
                    </label>
                    <select
                      value={draftTaskId}
                      onChange={(e) => setDraftTaskId(e.target.value)}
                      className="w-full bg-obs-800 border border-obs-500 text-steel-secondary text-xs rounded-[6px] px-2 py-1 focus:outline-none focus:border-copper/60"
                    >
                      {enabledTasks.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                      {task && !task.enabled && <option value={task.id}>{task.name}</option>}
                    </select>
                  </div>

                  {/* Description */}
                  <div>
                    <label className="text-[9px] text-steel-disabled uppercase tracking-widest block mb-1">
                      Note
                    </label>
                    <textarea
                      value={draftDescription}
                      onChange={(e) => setDraftDescription(e.target.value)}
                      placeholder="Add a note…"
                      rows={2}
                      className="w-full bg-obs-800 border border-obs-500 text-steel-secondary text-xs rounded-[6px] px-2 py-1 focus:outline-none focus:border-copper/60 resize-none placeholder:text-steel-disabled"
                    />
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      {!isActive && (
                        <button
                          onClick={() => handleDelete(session.id)}
                          disabled={saving}
                          className="text-[10px] text-red-400/70 hover:text-red-400 transition-colors disabled:opacity-40"
                        >
                          Delete
                        </button>
                      )}
                      {canResize && (
                        <button
                          onClick={() => setResizingId(session.id)}
                          disabled={saving}
                          className="text-[10px] text-steel-muted hover:text-steel-primary transition-colors disabled:opacity-40"
                        >
                          Resize
                        </button>
                      )}
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        onClick={closeEdit}
                        disabled={saving}
                        className="px-2 py-1 text-[10px] text-steel-muted hover:text-steel-primary transition-colors disabled:opacity-40"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => handleSave(session.id)}
                        disabled={saving}
                        className="px-2 py-1 text-[10px] bg-copper/20 border border-copper/40 text-copper-bright hover:bg-copper/30 rounded-[6px] transition-colors disabled:opacity-40"
                      >
                        {saving ? '…' : 'Save'}
                      </button>
                    </div>
                  </div>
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
