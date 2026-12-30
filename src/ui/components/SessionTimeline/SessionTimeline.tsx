import { CSSProperties, useCallback, useEffect, useRef, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { WorkSession, elapsedSeconds } from '../../../domain/session/WorkSession'
import { projectOf, splitNote } from '../../../domain/session/SessionNote'
import { useTicketTitles } from '../../hooks/useTicketTitles'
import { TWO_LINES, layoutBlocks } from './layoutBlocks'
import { Task } from '../../../domain/task/Task'
import { formatHours } from '../../../shared/duration'
import { formatTime } from '../../../shared/utils'
import { useAppStore } from '../../../app/store/appStore'
import { SessionTimeChange } from '../SessionResize/resizeSession'
import { notifyRulesChanged, useTimesheetRules } from '../../hooks/useTimesheetRules'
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
  const latestRef = useRef<HTMLDivElement>(null)
  const [saving, setSaving] = useState(false)

  const { timesheetService, jiraClient } = useServices()
  const lookupTicket = useCallback((key: string) => jiraClient.getIssueSummary(key), [jiraClient])
  const tickets = useAssignedTickets()
  const rules = useTimesheetRules(tasks)
  const selected = sessions.find((s) => s.id === selectedId)
  const closeModal = useCallback(() => onSelect(null), [onSelect])
  const projects = [
    ...(rules?.ticketProjects ?? []),
    ...(tickets?.issues ?? []).map((i) => projectOf(i.key)),
  ]
  const details = new Map(
    sessions.map((s) => {
      const rule = rules?.tasks[s.taskId]
      const split = splitNote(s.description, projects)
      const keys = rule?.kind === 'issue' && rule.issueKey ? [rule.issueKey] : split.tickets
      return [s.id, { keys, note: split.note }]
    }),
  )
  const titles = useTicketTitles([...details.values()].flatMap((d) => d.keys))
  const latestId = activeSession?.id ?? sessions[sessions.length - 1]?.id
  const [now, setNow] = useState(() => Date.now())
  const layout = layoutBlocks(sessions, now)
  const blockOf = new Map(layout.blocks.map((b) => [b.id, b]))

  useEffect(() => {
    if (!activeSession) return
    // The running block grows; every 10s is smooth enough at 2.4 px per minute
    const interval = setInterval(() => setNow(Date.now()), 10_000)
    return () => clearInterval(interval)
  }, [activeSession])

  useEffect(() => {
    latestRef.current?.scrollIntoView({ block: 'nearest' })
  }, [selectedDate, latestId])

  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selectedId])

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
      notifyRulesChanged()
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
    <div className="relative ml-10 my-2" style={{ height: layout.height }}>
      {layout.hours.map((hour) => (
        <div
          key={hour.label}
          className="absolute -left-10 right-0 flex items-center gap-2 pointer-events-none"
          style={{ top: hour.top, transform: 'translateY(-50%)' }}
        >
          <span className="w-8 text-right text-[10px] tabular-nums text-steel-muted">
            {hour.label}
          </span>
          <span className="flex-1 border-t border-dashed border-obs-500/70" />
        </div>
      ))}

      {layout.gaps.map((gap) => (
        <div
          key={gap.top}
          className="absolute inset-x-0 flex items-center justify-center rounded-[6px] border border-dashed border-obs-500 text-[10px] text-steel-muted"
          style={{ top: gap.top + 7, height: gap.height - 14 }}
        >
          {formatHours(gap.seconds)} not tracked
        </div>
      ))}

      {sessions.map((session) => {
        const block = blockOf.get(session.id)!
        const task = taskMap.get(session.taskId)
        const color = task?.color ?? '#7B8794'
        const isActive = session.id === activeSession?.id
        const isSelected = session.id === selectedId
        const canResume = !isActive && !!task?.enabled
        const { keys, note } = details.get(session.id)!
        const range = `${formatTime(session.startedAt)} – ${session.endedAt ? formatTime(session.endedAt) : 'now'}`
        const duration = formatHours(elapsedSeconds(session))
        const title = keys[0] ? titles.get(keys[0]) : null
        const second = title ?? (note || range)
        const open = () => onSelect(session.id)

        return (
          <div
            key={session.id}
            ref={
              isSelected
                ? selectedRef
                : session.id === latestId && !selectedId
                  ? latestRef
                  : undefined
            }
            role="button"
            tabIndex={0}
            aria-haspopup="dialog"
            aria-label={`${task?.name ?? 'Unknown'}, ${range}, ${duration}`}
            title={[task?.name ?? 'Unknown', keys.join(' '), range, duration]
              .filter(Boolean)
              .join(' · ')}
            onClick={open}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                open()
              }
            }}
            style={
              { top: block.top, height: block.height, '--block-color': color } as CSSProperties
            }
            className={`session-block group absolute inset-x-0 px-2 rounded-[6px] border-l-[3px] overflow-hidden cursor-pointer ${
              block.height < TWO_LINES ? 'flex items-center' : 'pt-1'
            } ${
              isActive
                ? 'ring-1 ring-inset ring-copper/60'
                : isSelected
                  ? 'ring-1 ring-inset ring-steel-primary/40'
                  : ''
            }`}
          >
            <div className="w-full min-w-0">
              <div className="flex items-center gap-1.5 text-xs leading-5">
                <span className="truncate font-medium text-steel-primary">
                  {task?.name ?? 'Unknown'}
                </span>
                {keys[0] && (
                  <span className="shrink-0 font-mono text-[10px] text-steel-secondary">
                    {keys[0]}
                    {keys.length > 1 && ` +${keys.length - 1}`}
                  </span>
                )}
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
                    className="ml-auto p-0.5 rounded-[4px] text-steel-muted hover:text-copper-bright hover:bg-copper/10 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity shrink-0 disabled:pointer-events-none"
                  >
                    <RotateCcw size={12} />
                  </button>
                )}
                <span
                  className={`${canResume ? '' : 'ml-auto'} shrink-0 tabular-nums ${isActive ? 'text-copper-bright' : 'text-steel-secondary'}`}
                >
                  {duration}
                </span>
              </div>
              {block.height >= TWO_LINES && (
                <div className="truncate text-[11px] leading-4 text-steel-secondary">{second}</div>
              )}
              {block.height >= TWO_LINES + 18 && second !== range && (
                <div className="truncate text-[10px] leading-4 tabular-nums text-steel-muted">
                  {range}
                </div>
              )}
            </div>
          </div>
        )
      })}

      {activeSession && blockOf.has(activeSession.id) && (
        <div
          className="absolute -left-1.5 right-0 border-t-[1.5px] border-copper-bright pointer-events-none"
          style={{
            top: blockOf.get(activeSession.id)!.top + blockOf.get(activeSession.id)!.height,
          }}
        >
          <span className="absolute -left-0.5 -top-[4px] w-1.5 h-1.5 rounded-full bg-copper-bright" />
        </div>
      )}

      {selected && rules && (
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
