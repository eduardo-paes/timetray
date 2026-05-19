import { useEffect, useRef, useState } from 'react'
import { Check, Plus, X } from 'lucide-react'
import { SessionTimeline } from '../../components/SessionTimeline/SessionTimeline'
import { WorkSession } from '../../../domain/session/WorkSession'
import { Task } from '../../../domain/task/Task'

interface Props {
  daySessions: WorkSession[]
  tasks: Task[]
  onUpdateSession: (
    id: string,
    data: { description?: string | null; taskId?: string | null; title?: string | null },
  ) => Promise<void>
  onDeleteSession: (id: string) => Promise<void>
  onStartSession: (title: string, taskId: string | null) => Promise<void>
  onResumeSession: (id: string) => Promise<void>
}

export function SidebarRight({
  daySessions,
  tasks,
  onUpdateSession,
  onDeleteSession,
  onStartSession,
  onResumeSession,
}: Props) {
  const enabledTasks = tasks.filter((t) => t.enabled)
  const [showForm, setShowForm] = useState(false)
  const [title, setTitle] = useState('')
  const [taskId, setTaskId] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (showForm) {
      const t = setTimeout(() => inputRef.current?.focus(), 50)
      return () => clearTimeout(t)
    }
  }, [showForm])

  function resetForm() {
    setTitle('')
    setTaskId('')
  }

  function openForm() {
    resetForm()
    setShowForm(true)
  }

  function closeForm() {
    setShowForm(false)
  }

  const canSubmit = !!(title.trim() || taskId)

  async function handleConfirm() {
    if (!canSubmit || submitting) return
    setSubmitting(true)
    try {
      await onStartSession(title.trim(), taskId || null)
      setShowForm(false)
      resetForm()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex flex-col h-full p-4 gap-4 overflow-hidden">
      <div className="flex-shrink-0">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[10px] text-steel-disabled uppercase tracking-widest font-medium">
            Sessions
          </span>
          <button
            onClick={showForm ? closeForm : openForm}
            className="flex items-center gap-1 text-[11px] bg-copper hover:bg-copper-bright text-obs-950 font-medium px-2 py-0.5 rounded transition-colors"
          >
            <Plus size={10} strokeWidth={2.5} />
            Add
          </button>
        </div>

        <div
          className={`grid transition-[grid-template-rows] duration-200 ease-in-out ${
            showForm ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
          }`}
        >
          <div className="overflow-hidden">
            <div
              className={`bg-obs-700 border border-obs-500 rounded-[8px] px-2.5 py-2.5 space-y-2 transition-opacity duration-150 ${
                showForm ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <input
                  ref={inputRef}
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleConfirm()
                    if (e.key === 'Escape') closeForm()
                  }}
                  placeholder="Title"
                  className="flex-1 min-w-0 bg-obs-800 border border-obs-500 text-steel-secondary text-xs rounded-[6px] px-2 py-1 focus:outline-none focus:border-copper/60 placeholder:text-steel-disabled"
                />
                <button
                  onClick={handleConfirm}
                  disabled={!canSubmit || submitting}
                  title="Start tracking"
                  className="flex-shrink-0 w-7 h-7 flex items-center justify-center bg-copper/20 border border-copper/40 text-copper-bright hover:bg-copper/30 rounded-[6px] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Check size={12} strokeWidth={2.5} />
                </button>
                <button
                  onClick={closeForm}
                  disabled={submitting}
                  title="Cancel"
                  className="flex-shrink-0 w-7 h-7 flex items-center justify-center text-steel-muted hover:text-steel-primary border border-transparent hover:border-obs-500 rounded-[6px] transition-colors disabled:opacity-40"
                >
                  <X size={12} strokeWidth={2.5} />
                </button>
              </div>
              <select
                value={taskId}
                onChange={(e) => setTaskId(e.target.value)}
                className="w-full bg-obs-800 border border-obs-500 text-steel-secondary text-xs rounded-[6px] px-2 py-1 focus:outline-none focus:border-copper/60"
              >
                <option value="">Select Task</option>
                {enabledTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <SessionTimeline
          sessions={daySessions}
          tasks={tasks}
          onUpdateSession={onUpdateSession}
          onDeleteSession={onDeleteSession}
          onResumeSession={onResumeSession}
        />
      </div>
    </div>
  )
}
