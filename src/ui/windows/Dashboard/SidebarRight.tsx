import { SessionTimeline } from '../../components/SessionTimeline/SessionTimeline'
import { WorkSession } from '../../../domain/session/WorkSession'
import { Task } from '../../../domain/task/Task'
import { SessionTimeChange } from '../../components/SessionResize/resizeSession'

interface Props {
  daySessions: WorkSession[]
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
  tasks,
  onUpdateSession,
  onDeleteSession,
  onResumeSession,
  onResizeSessions,
}: Props) {
  return (
    <div className="flex flex-col h-full p-4 gap-4 overflow-hidden">
      <div className="flex-shrink-0">
        <div className="text-[10px] text-steel-disabled uppercase tracking-widest font-medium mb-2">
          Sessions
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <SessionTimeline
          sessions={daySessions}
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
