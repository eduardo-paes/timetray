import { CSSProperties, useCallback, useEffect, useRef, useState } from 'react'
import { Circle, RotateCcw } from 'lucide-react'
import { WorkSession, elapsedSeconds } from '../../../domain/session/WorkSession'
import { Task } from '../../../domain/task/Task'
import { formatHours } from '../../../shared/duration'
import { formatTime } from '../../../shared/utils'
import { useAppStore } from '../../../app/store/appStore'
import { SessionTimeChange } from '../SessionResize/resizeSession'
import { TimesheetRules } from '../../../domain/timesheet/Timesheet'
import { useServices } from '../../../app/providers/AppProvider'
import { useAssignedTickets } from '../../hooks/useAssignedTickets'
import { SessionModal } from './SessionModal'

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

  const { timesheetService, jiraClient } = useServices()
  const lookupTicket = useCallback((key: string) => jiraClient.getIssueSummary(key), [jiraClient])
  const tickets = useAssignedTickets()
  const [rules, setRules] = useState<TimesheetRules | null>(null)
  const selected = sessions.find((s) => s.id === selectedId)
  const closeModal = useCallback(() => onSelect(null), [onSelect])

  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selectedId])

  useEffect(() => {
    let isStale = false
    timesheetService.getRules(tasks).then((loaded) => !isStale && setRules(loaded))
    return () => {
      isStale = true
    }
  }, [timesheetService, tasks])

  if (sessions.length === 0) {
    return <p className="px-1 text-steel-muted text-xs">None on this day.</p>
  }

  async function handleSave(
    id: string,
    taskId: string,
    description: string | null,
    picked: string[],
  ) {
    if (picked.length > 0) {
      await timesheetService.addTicketProjects(picked, tasks)
      setRules(await timesheetService.getRules(tasks))
    }
    await onUpdateSession(id, { taskId, description })
  }

  async function handleDelete(id: string) {
    await onDeleteSession(id)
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

  return (
    <div className="space-y-1 overflow-y-auto">
      {[...sessions].reverse().map((session) => {
        const task = taskMap.get(session.taskId)
        const isActive = session.id === activeSession?.id
        const isSelected = session.id === selectedId
        const canResume = !isActive && !!task?.enabled
        const open = () => onSelect(session.id)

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
              aria-haspopup="dialog"
              style={{ '--task-color': task?.color ?? '#7B8794' } as CSSProperties}
              onClick={open}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  open()
                }
              }}
              className={`task-hover group w-full flex items-center gap-2 px-2.5 py-2 text-xs text-left rounded-[8px] cursor-pointer ${
                isActive
                  ? 'bg-copper/8 border border-copper/30'
                  : isSelected
                    ? 'bg-obs-700 border border-obs-500'
                    : 'bg-obs-800/50 hover:bg-obs-800 border border-transparent'
              }`}
            >
              <span className="task-dot w-2 h-2 rounded-full shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="text-steel-primary truncate font-medium">
                  {task?.name ?? 'Unknown'}
                </div>
                <div className="text-steel-muted text-[11px] tabular-nums">
                  {formatTime(session.startedAt)}
                  {session.endedAt ? ` – ${formatTime(session.endedAt)}` : ' – now'}
                </div>
                {session.description && (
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
          </div>
        )
      })}

      {selected && (
        <SessionModal
          key={selected.id}
          session={selected}
          tasks={tasks}
          isActive={selected.id === activeSession?.id}
          rules={rules}
          tickets={tickets}
          onSave={(taskId, description, picked) =>
            handleSave(selected.id, taskId, description, picked)
          }
          onDelete={selected.id === activeSession?.id ? undefined : () => handleDelete(selected.id)}
          onResume={
            selected.id !== activeSession?.id && taskMap.get(selected.taskId)?.enabled
              ? () => handleResume(selected.id)
              : undefined
          }
          sessions={sessions}
          date={selectedDate}
          onResize={onResizeSessions}
          lookupTicket={lookupTicket}
          onClose={closeModal}
        />
      )}
    </div>
  )
}
