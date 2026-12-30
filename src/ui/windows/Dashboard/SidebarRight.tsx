import { SessionTimeline } from '../../components/SessionTimeline/SessionTimeline'
import { WorkSession } from '../../../domain/session/WorkSession'
import { Task } from '../../../domain/task/Task'
import { SessionTimeChange } from '../../components/SessionResize/resizeSession'

interface Props {
  daySessions: WorkSession[]
  selectedSessionId: string | null
  onSelectSession: (id: string | null) => void
  tasks: Task[]
  onUpdateSession: (
    id: string,
    data: { description?: string | null; taskId?: string },
  ) => Promise<void>
  onDeleteSession: (id: string) => Promise<void>
  onResumeSession: (id: string) => Promise<void>
  onResizeSessions: (changes: SessionTimeChange[]) => Promise<void>
}

export function SidebarRight({
  daySessions,
  selectedSessionId,
  onSelectSession,
  tasks,
  onUpdateSession,
  onDeleteSession,
  onResumeSession,
  onResizeSessions,
}: Props) {
  return (
    <div className="flex flex-col h-full px-4 pt-6 pb-4 gap-3 overflow-hidden">
      <h2 className="shrink-0 px-1 text-sm font-medium text-steel-primary">Sessions</h2>

      {/* The padding leaves room for the hover zoom, so it never adds a horizontal scrollbar */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden -mx-2 px-2 py-1">
        <SessionTimeline
          sessions={daySessions}
          selectedId={selectedSessionId}
          onSelect={onSelectSession}
          tasks={tasks}
          onUpdateSession={onUpdateSession}
          onDeleteSession={onDeleteSession}
          onResumeSession={onResumeSession}
          onResizeSessions={onResizeSessions}
        />
      </div>
    </div>
  )
}
