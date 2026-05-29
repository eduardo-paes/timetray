import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { DaySummary } from '../../../domain/summary/DaySummary'
import { WorkSession, elapsedSeconds } from '../../../domain/session/WorkSession'
import { formatDuration } from '../../../shared/utils'

interface SessionGroup {
  label: string
  totalSeconds: number
  count: number
}

function groupByDescription(sessions: WorkSession[]): SessionGroup[] {
  const named = new Map<string, { label: string; totalSeconds: number; count: number }>()
  let unnamedSeconds = 0
  let unnamedCount = 0

  for (const s of sessions) {
    if (!s.endedAt) continue
    const dur = elapsedSeconds(s)
    if (s.description?.trim()) {
      const label = s.description.trim()
      const key = label.toLowerCase()
      const prev = named.get(key) ?? { label, totalSeconds: 0, count: 0 }
      named.set(key, { label: prev.label, totalSeconds: prev.totalSeconds + dur, count: prev.count + 1 })
    } else {
      unnamedSeconds += dur
      unnamedCount++
    }
  }

  const groups: SessionGroup[] = [...named.values()]
    .sort((a, b) => b.totalSeconds - a.totalSeconds)

  if (unnamedCount > 0) {
    groups.push({ label: '(no description)', totalSeconds: unnamedSeconds, count: unnamedCount })
  }

  return groups
}

interface Props {
  summary: DaySummary | null
  sessions: WorkSession[]
}

export function DayOverview({ summary, sessions }: Props) {
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null)

  if (!summary || summary.totalSeconds === 0) {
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
          <div className="text-[10px] text-steel-disabled uppercase tracking-wider mb-1">Sessions</div>
          <div className="text-2xl font-mono font-bold text-steel-primary tabular-nums">
            {summary.sessionCount}
          </div>
        </div>
      </div>

      {/* Bar chart */}
      <div className="space-y-3">
        <div className="text-[10px] text-steel-disabled uppercase tracking-widest">Time per Task</div>
        <div className="space-y-3">
          {summary.taskBreakdown.map(({ task, seconds, percentage }) => {
            const isExpanded = expandedTaskId === task.id
            const taskSessions = sessions.filter((s) => s.taskId === task.id)
            const groups = isExpanded ? groupByDescription(taskSessions) : []

            return (
              <div key={task.id} className="space-y-1">
                <button
                  onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                  className="w-full flex justify-between items-center text-xs text-left hover:opacity-80 transition-opacity"
                >
                  <span className="flex items-center gap-2 text-steel-secondary">
                    <ChevronRight
                      size={12}
                      className={`transition-transform duration-200 text-steel-disabled flex-shrink-0 ${isExpanded ? 'rotate-90' : ''}`}
                    />
                    <span
                      className="w-2 h-2 rounded-full flex-shrink-0"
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
                  className={`grid transition-[grid-template-rows] duration-200 ease-in-out ${
                    isExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="pt-2 pb-1 pl-9 space-y-1.5">
                      {groups.length === 0 ? (
                        <div className="text-xs text-steel-disabled italic">Sem sessões registradas</div>
                      ) : (
                        groups.map((group) => (
                          <div key={group.label} className="flex justify-between items-center text-xs">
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
