import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { DaySummary } from '../../../domain/summary/DaySummary'
import { buildDayRibbon } from '../../../domain/summary/DayRibbon'
import { WorkSession, elapsedSeconds } from '../../../domain/session/WorkSession'
import { Task } from '../../../domain/task/Task'
import { formatHours } from '../../../shared/duration'
import { daysFrom, formatTime, todayString } from '../../../shared/utils'
import { DayRibbon } from '../Home/DayRibbon'
import { groupByDescription } from './groupByDescription'

const REFRESH_MS = 10_000

interface Props {
  summary: DaySummary
  sessions: WorkSession[]
  tasks: Task[]
  selectedSessionId: string | null
  onSelectSession: (id: string) => void
  onSelectDate: (date: string) => void
}

function dayName(date: string, today: string): string {
  if (date === today) return 'Today'
  if (date === daysFrom(today, -1)) return 'Yesterday'
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' })
}

export function DayOverview(props: Props) {
  const { summary, sessions } = props
  const { date } = summary
  const today = todayString()
  const navCls =
    'p-1.5 rounded-[6px] text-steel-muted hover:text-steel-primary hover:bg-obs-800 transition-colors disabled:opacity-30 disabled:pointer-events-none'

  return (
    <>
      <section className="shrink-0">
        <div className="flex items-center gap-3 mb-3">
          <h2 className="text-lg font-semibold tracking-tight text-steel-primary">
            {dayName(date, today)}
            <span className="ml-2 text-sm font-normal text-steel-muted">
              {new Date(`${date}T12:00:00`).toLocaleDateString('en-US', {
                day: 'numeric',
                month: 'long',
              })}
            </span>
          </h2>
          {date !== today && (
            <button
              onClick={() => props.onSelectDate(today)}
              className="text-xs text-copper-bright hover:underline"
            >
              Back to today
            </button>
          )}
          <div className="ml-auto flex">
            <button
              aria-label="Previous day"
              onClick={() => props.onSelectDate(daysFrom(date, -1))}
              className={navCls}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              aria-label="Next day"
              disabled={date >= today}
              onClick={() => props.onSelectDate(daysFrom(date, 1))}
              className={navCls}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        {sessions.length === 0 ? (
          <div className="py-12 rounded-[14px] border border-dashed border-obs-500 text-center text-sm text-steel-muted">
            {date === today ? 'Your day shows up here as you track it.' : 'Nothing tracked.'}
          </div>
        ) : (
          <DayCard {...props} />
        )}
      </section>

      {sessions.length > 0 && <TaskTimes summary={summary} sessions={sessions} />}
    </>
  )
}

function DayCard({ summary, sessions, tasks, selectedSessionId, onSelectSession }: Props) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), REFRESH_MS)
    return () => clearInterval(interval)
  }, [])

  const ribbon = buildDayRibbon(summary.date, sessions, now)
  const last = sessions[sessions.length - 1]
  const facts = [
    {
      label: 'Hours',
      value: `${formatTime(sessions[0].startedAt)} – ${last.endedAt ? formatTime(last.endedAt) : 'now'}`,
    },
    { label: 'Not tracked', value: formatHours(ribbon.gapSeconds) },
    { label: 'Sessions', value: String(summary.sessionCount) },
  ]

  return (
    <div className="p-5 rounded-[14px] bg-obs-900 border border-obs-500">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 mb-5">
        <div>
          <div className="text-xs text-steel-muted">Tracked</div>
          <div className="text-3xl font-semibold tabular-nums tracking-tight text-steel-primary">
            {formatHours(summary.totalSeconds)}
          </div>
        </div>
        <dl className="flex gap-7">
          {facts.map(({ label, value }) => (
            <div key={label}>
              <dt className="text-xs text-steel-muted">{label}</dt>
              <dd className="mt-0.5 text-sm font-medium tabular-nums whitespace-nowrap text-steel-secondary">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <DayRibbon
        ribbon={ribbon}
        tasks={tasks}
        selectedSessionId={selectedSessionId}
        onSelectSession={onSelectSession}
      />
    </div>
  )
}

function TaskTimes({ summary, sessions }: Pick<Props, 'summary' | 'sessions'>) {
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null)
  const groupsByTask = useMemo(() => {
    const byTask = new Map<string, WorkSession[]>()
    for (const s of sessions) byTask.set(s.taskId, [...(byTask.get(s.taskId) ?? []), s])
    return new Map([...byTask].map(([id, list]) => [id, groupByDescription(list)]))
  }, [sessions])

  return (
    <section>
      <h3 className="mb-2 text-sm font-medium text-steel-primary">Time per task</h3>
      <div className="-mx-3">
        {summary.taskBreakdown.map(({ task, seconds, percentage }) => {
          const isExpanded = expandedTaskId === task.id
          const groups = groupsByTask.get(task.id) ?? []
          const running = sessions.find((s) => s.taskId === task.id && !s.endedAt)
          const notes = groups.filter((g) => g.label !== '(no description)').map((g) => g.label)
          const runningNote = running?.description
          if (runningNote && !notes.includes(runningNote)) notes.unshift(runningNote)
          const color = task.color ?? '#7B8794'

          return (
            <div key={task.id}>
              <button
                type="button"
                aria-expanded={isExpanded}
                aria-controls={`task-sessions-${task.id}`}
                onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                className="w-full px-3 py-2.5 rounded-[10px] text-left hover:bg-obs-900 transition-colors"
              >
                <span className="flex items-baseline gap-3 text-sm">
                  <span className="shrink-0 font-medium text-steel-primary">{task.name}</span>
                  <span className="flex-1 min-w-0 truncate text-xs text-steel-muted">
                    {!isExpanded && notes.join(' · ')}
                  </span>
                  <span className="shrink-0 tabular-nums text-steel-primary">
                    {formatHours(seconds)}
                  </span>
                  <span className="shrink-0 w-9 text-right text-xs tabular-nums text-steel-muted">
                    {percentage}%
                  </span>
                  <ChevronRight
                    size={14}
                    className={`shrink-0 self-center text-steel-muted transition-transform duration-200 ${isExpanded ? 'rotate-90' : ''}`}
                  />
                </span>
                <span className="block h-1.5 mt-2 rounded-full bg-obs-600 overflow-hidden">
                  <span
                    className="block h-full rounded-full transition-[width] duration-300"
                    style={{ width: `${percentage}%`, backgroundColor: color }}
                  />
                </span>
              </button>
              <div
                id={`task-sessions-${task.id}`}
                inert={!isExpanded}
                className={`grid transition-[grid-template-rows] duration-200 ease-in-out ${
                  isExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                }`}
              >
                <div className="overflow-hidden">
                  <div
                    className="ml-3 mr-10 mt-1 mb-3 pl-4 border-l-2 space-y-1.5"
                    style={{ borderColor: color }}
                  >
                    {running && (
                      <div className="flex justify-between gap-4 text-xs">
                        <span className={runningNote ? 'text-steel-secondary' : 'text-steel-muted'}>
                          {runningNote ?? 'No note'}
                          <span className="ml-1.5 text-copper-bright">running</span>
                        </span>
                        <span className="shrink-0 tabular-nums text-steel-muted">
                          {formatHours(elapsedSeconds(running))}
                        </span>
                      </div>
                    )}
                    {groups.map((group) => (
                      <div key={group.label} className="flex justify-between gap-4 text-xs">
                        <span
                          className={
                            group.label === '(no description)'
                              ? 'text-steel-muted'
                              : 'text-steel-secondary'
                          }
                        >
                          {group.label === '(no description)' ? 'No note' : group.label}
                          {group.count > 1 && (
                            <span className="ml-1.5 text-steel-muted">×{group.count}</span>
                          )}
                        </span>
                        <span className="shrink-0 tabular-nums text-steel-muted">
                          {formatHours(group.totalSeconds)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
