import { useMemo, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { DaySummary } from '../../../domain/summary/DaySummary'
import { WorkSession } from '../../../domain/session/WorkSession'
import { formatDuration } from '../../../shared/utils'
import { groupByDescription } from './groupByDescription'

interface Props {
  summary: DaySummary
  sessions: WorkSession[]
}

export function DayOverview({ summary, sessions }: Props) {
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null)

  const sessionsByTaskId = useMemo(() => {
    const map = new Map<string, WorkSession[]>()
    for (const s of sessions) {
      const list = map.get(s.taskId) ?? []
      list.push(s)
      map.set(s.taskId, list)
    }
    return map
  }, [sessions])

  if (summary.totalSeconds === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-steel-disabled text-sm">
        <p>Select a day in the calendar or switch tasks above.</p>
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-y-auto px-8 py-6 space-y-6">
      {/* Metrics */}
      <div className="grid grid-cols-2 gap-3 max-w-sm">
        <div className="bg-obs-800 rounded-[10px] p-4 border-t-2 border-t-copper/25">
          <div className="text-[10px] text-steel-disabled uppercase tracking-wider mb-1">Total</div>
          <div className="text-2xl font-mono font-bold text-steel-primary tabular-nums">
            {formatDuration(summary.totalSeconds)}
          </div>
        </div>
        <div className="bg-obs-800 rounded-[10px] p-4 border-t-2 border-t-copper/25">
          <div className="text-[10px] text-steel-disabled uppercase tracking-wider mb-1">
            Sessions
          </div>
          <div className="text-2xl font-mono font-bold text-steel-primary tabular-nums">
            {summary.sessionCount}
          </div>
        </div>
      </div>

      {/* Bar chart */}
      <div className="space-y-3">
        <div className="text-[10px] text-steel-disabled uppercase tracking-widest">
          Time per Task
        </div>
        <div className="space-y-3">
          {summary.taskBreakdown.map(({ task, seconds, percentage }) => {
            const isExpanded = expandedTaskId === task.id
            const groups = isExpanded ? groupByDescription(sessionsByTaskId.get(task.id) ?? []) : []

            return (
              <div key={task.id} className="space-y-1">
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  aria-controls={`task-sessions-${task.id}`}
                  onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                  className="w-full flex justify-between items-center text-xs text-left hover:opacity-80 transition-opacity"
                >
                  <span className="flex items-center gap-2 text-steel-secondary">
                    <ChevronRight
                      size={12}
                      className={`transition-transform duration-200 text-steel-disabled shrink-0 ${isExpanded ? 'rotate-90' : ''}`}
                    />
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: task.color ?? '#7B8794' }}
                    />
                    <span>{task.name}</span>
                  </span>
                  <span className="text-steel-muted font-mono tabular-nums">
                    {formatDuration(seconds)}
                    <span className="text-steel-disabled ml-2">{percentage}%</span>
                  </span>
                </button>
                <div className="h-2.5 bg-obs-400 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${percentage}%`,
                      backgroundColor: task.color ?? '#7B8794',
                    }}
                  />
                </div>
                <div
                  id={`task-sessions-${task.id}`}
                  className={`grid transition-[grid-template-rows] duration-200 ease-in-out ${
                    isExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="pt-2 pb-1 pl-9 space-y-1.5">
                      {groups.length === 0 ? (
                        <div className="text-xs text-steel-disabled italic">
                          No sessions recorded
                        </div>
                      ) : (
                        groups.map((group) => (
                          <div
                            key={group.label}
                            className="flex justify-between items-center text-xs"
                          >
                            <span
                              className={
                                group.label === '(no description)'
                                  ? 'text-steel-disabled italic'
                                  : 'text-steel-secondary'
                              }
                            >
                              {group.label}
                              {group.count > 1 && (
                                <span className="text-steel-disabled ml-1.5">×{group.count}</span>
                              )}
                            </span>
                            <span className="text-steel-muted font-mono tabular-nums">
                              {formatDuration(group.totalSeconds)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
