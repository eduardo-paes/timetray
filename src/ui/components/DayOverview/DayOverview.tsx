import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, StickyNote } from 'lucide-react'
import { DaySummary } from '../../../domain/summary/DaySummary'
import { buildDayRibbon } from '../../../domain/summary/DayRibbon'
import { WorkSession } from '../../../domain/session/WorkSession'
import { projectOf } from '../../../domain/session/SessionNote'
import { Task } from '../../../domain/task/Task'
import { formatHours } from '../../../shared/duration'
import { daysFrom, formatTime, todayString } from '../../../shared/utils'
import { DayRibbon } from '../Home/DayRibbon'
import { useAssignedTickets } from '../../hooks/useAssignedTickets'
import { useTicketTitles } from '../../hooks/useTicketTitles'
import { useTimesheetRules } from '../../hooks/useTimesheetRules'
import { TimeGroup, groupTaskTime } from './groupTaskTime'

const REFRESH_MS = 10_000
const DEFAULT_COLOR = '#7B8794'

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

      {sessions.length > 0 && (
        <TaskTimes summary={summary} sessions={sessions} tasks={props.tasks} />
      )}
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

function TaskTimes({ summary, sessions, tasks }: Pick<Props, 'summary' | 'sessions' | 'tasks'>) {
  const rules = useTimesheetRules(tasks)
  const assigned = useAssignedTickets()
  const projects = useMemo(
    () => [
      ...new Set([
        ...(rules?.ticketProjects ?? []),
        ...(assigned?.issues ?? []).map((i) => projectOf(i.key)),
      ]),
    ],
    [rules, assigned],
  )
  const groupsByTask = useMemo(() => {
    const byTask = new Map<string, WorkSession[]>()
    for (const s of sessions) byTask.set(s.taskId, [...(byTask.get(s.taskId) ?? []), s])
    return new Map([...byTask].map(([id, list]) => [id, groupTaskTime(list, projects)]))
  }, [sessions, projects])
  const runningTaskId = sessions.find((s) => !s.endedAt)?.taskId ?? null
  const [expanded, setExpanded] = useState<string | null>(runningTaskId)
  const titles = useTicketTitles(
    [...groupsByTask.values()].flatMap((groups) => groups.flatMap((g) => g.ticket ?? [])),
  )

  return (
    <section className="p-5 rounded-[14px] bg-obs-900 border border-obs-500">
      <div className="flex items-baseline justify-between mb-3">
        <h3 className="text-sm font-medium text-steel-primary">Time per task</h3>
        <span className="text-xs text-steel-muted">
          {summary.taskBreakdown.length} {summary.taskBreakdown.length === 1 ? 'task' : 'tasks'}
        </span>
      </div>

      <div className="flex h-2 gap-0.5 mb-4 rounded-full overflow-hidden" aria-hidden>
        {summary.taskBreakdown.map(({ task, seconds }) => (
          <span
            key={task.id}
            className="h-full transition-[flex-grow] duration-300"
            style={{ flexGrow: seconds, backgroundColor: task.color ?? DEFAULT_COLOR }}
          />
        ))}
      </div>

      <div className="-mx-2 space-y-0.5">
        {summary.taskBreakdown.map(({ task, seconds, percentage }) => {
          const isExpanded = expanded === task.id
          const groups = groupsByTask.get(task.id) ?? []
          const ticketCount = groups.filter((g) => g.ticket).length
          const sessionCount = sessions.filter((s) => s.taskId === task.id).length
          const isRunning = runningTaskId === task.id
          const color = task.color ?? DEFAULT_COLOR
          const facts = [
            ticketCount > 0 && `${ticketCount} ${ticketCount === 1 ? 'ticket' : 'tickets'}`,
            `${sessionCount} ${sessionCount === 1 ? 'session' : 'sessions'}`,
          ].filter(Boolean)

          return (
            <div
              key={task.id}
              className={`rounded-[10px] transition-colors ${isExpanded ? 'bg-obs-950/50' : ''}`}
            >
              <button
                type="button"
                aria-expanded={isExpanded}
                aria-controls={`task-time-${task.id}`}
                onClick={() => setExpanded(isExpanded ? null : task.id)}
                className="w-full flex items-center gap-3 px-2 py-2.5 rounded-[10px] text-left hover:bg-obs-800/60 transition-colors"
              >
                <span
                  className="grid place-items-center w-8 h-8 shrink-0 rounded-[8px]"
                  style={{ backgroundColor: `color-mix(in srgb, ${color} 16%, transparent)` }}
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${isRunning ? 'animate-pulse' : ''}`}
                    style={{ backgroundColor: color }}
                  />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-steel-primary">
                      {task.name}
                    </span>
                    {isRunning && (
                      <span className="shrink-0 text-[10px] font-medium uppercase tracking-wider text-copper-bright">
                        Now
                      </span>
                    )}
                  </span>
                  <span className="block mt-0.5 text-xs text-steel-muted">{facts.join(' · ')}</span>
                  <span className="block h-1 mt-2 rounded-full bg-obs-600 overflow-hidden">
                    <span
                      className="block h-full rounded-full transition-[width] duration-300"
                      style={{ width: `${percentage}%`, backgroundColor: color }}
                    />
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-medium tabular-nums text-steel-primary">
                    {formatHours(seconds)}
                  </span>
                  <span className="block text-xs tabular-nums text-steel-muted">{percentage}%</span>
                </span>
                <ChevronRight
                  size={14}
                  className={`shrink-0 text-steel-muted transition-transform duration-200 ${isExpanded ? 'rotate-90' : ''}`}
                />
              </button>
              <div
                id={`task-time-${task.id}`}
                inert={!isExpanded}
                className={`grid transition-[grid-template-rows] duration-200 ease-in-out ${
                  isExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                }`}
              >
                <ul className="overflow-hidden">
                  {groups.map((group) => (
                    <TimeGroupRow
                      key={group.id}
                      group={group}
                      title={group.ticket ? titles.get(group.ticket) : undefined}
                      isTitleLoaded={!group.ticket || titles.has(group.ticket)}
                      share={seconds > 0 ? group.seconds / seconds : 0}
                      color={color}
                    />
                  ))}
                  <li className="h-2" aria-hidden />
                </ul>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function TimeGroupRow({
  group,
  title,
  isTitleLoaded,
  share,
  color,
}: {
  group: TimeGroup
  title: string | null | undefined
  isTitleLoaded: boolean
  share: number
  color: string
}) {
  const note = group.notes.join(' · ')
  const label = group.ticket
    ? (title ?? (isTitleLoaded ? 'Not found in Jira' : 'Loading the title…'))
    : note || 'No note'

  return (
    <li className="flex items-center gap-3 ml-[52px] mr-2 py-1.5 pr-6">
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-2 min-w-0 text-xs">
          {group.ticket ? (
            <span className="shrink-0 font-mono text-[11px] text-steel-secondary">
              {group.ticket}
            </span>
          ) : (
            <StickyNote size={12} className="shrink-0 text-steel-muted" />
          )}
          <span
            className={`truncate ${
              group.ticket || note ? 'text-steel-primary/90' : 'italic text-steel-muted'
            }`}
            title={label}
          >
            {label}
          </span>
          {group.isRunning && (
            <span className="shrink-0 flex items-center gap-1 text-[10px] text-copper-bright">
              <span className="w-1.5 h-1.5 rounded-full bg-copper-bright animate-pulse" />
              running
            </span>
          )}
        </span>
        {group.ticket && note && (
          <span className="block mt-0.5 truncate text-[11px] text-steel-muted">{note}</span>
        )}
      </span>
      <span className="w-16 h-1 shrink-0 rounded-full bg-obs-600 overflow-hidden" aria-hidden>
        <span
          className="block h-full rounded-full opacity-70"
          style={{ width: `${Math.round(share * 100)}%`, backgroundColor: color }}
        />
      </span>
      <span className="w-12 shrink-0 text-right text-xs tabular-nums text-steel-secondary">
        {formatHours(Math.round(group.seconds))}
      </span>
    </li>
  )
}
