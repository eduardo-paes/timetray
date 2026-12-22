import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { useAppStore } from '../../../app/store/appStore'
import { useServices } from '../../../app/providers/AppProvider'
import { elapsedSeconds } from '../../../domain/session/WorkSession'
import {
  PeriodSummary,
  TopicTime,
  buildPeriodSummary,
  timeByTopic,
} from '../../../domain/summary/PeriodSummary'
import { formatHours } from '../../../shared/duration'
import { daysAgo, isoToLocalDate } from '../../../shared/utils'
import { DailyChart } from './DailyChart'
import { HoursHeatmap } from './HoursHeatmap'
import { formatDay } from './formatDay'

const PERIODS = [7, 30, 90]
const TOP_TOPICS = 8

interface Props {
  onOpenDay: (date: string) => void
  onClose: () => void
}

interface Loaded {
  current: PeriodSummary
  previous: PeriodSummary
  topics: TopicTime[]
}

/** Dates from `from` to `to` days ago, oldest first. */
function dateRange(from: number, to: number): string[] {
  return Array.from({ length: from - to + 1 }, (_, i) => daysAgo(from - i))
}

export function DashboardPanel({ onOpenDay, onClose }: Props) {
  const { sessionService, timesheetService } = useServices()
  const tasks = useAppStore((s) => s.tasks)
  const activeSessionId = useAppStore((s) => s.activeSession?.id)
  const [period, setPeriod] = useState(30)
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let isStale = false
    const dates = dateRange(period - 1, 0)
    const previousDates = dateRange(2 * period - 1, period)
    Promise.all([
      sessionService.getSessionsByDateRange(previousDates[0], dates[dates.length - 1]),
      timesheetService.getRules(tasks),
    ])
      .then(([sessions, { ticketProjects }]) => {
        if (isStale) return
        const inPeriod = sessions.filter((s) => isoToLocalDate(s.startedAt) >= dates[0])
        setData({
          current: buildPeriodSummary(dates, sessions, tasks),
          previous: buildPeriodSummary(previousDates, sessions, tasks),
          topics: timeByTopic(inPeriod, ticketProjects),
        })
      })
      .catch((e) => !isStale && setError(String(e)))
    return () => {
      isStale = true
    }
  }, [sessionService, timesheetService, tasks, period, activeSessionId])

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="flex items-center gap-6 px-8 py-5 border-b border-obs-500/60 flex-shrink-0">
        <h2 className="text-lg font-semibold text-steel-primary">Dashboard</h2>
        <div className="flex gap-1" role="group" aria-label="Period">
          {PERIODS.map((days) => (
            <button
              key={days}
              onClick={() => setPeriod(days)}
              aria-pressed={days === period}
              className={`px-3 py-1 text-xs rounded-[10px] border transition-colors ${
                days === period
                  ? 'bg-copper/10 border-copper/50 text-copper-bright'
                  : 'border-transparent text-steel-muted hover:text-steel-primary'
              }`}
            >
              Last {days} days
            </button>
          ))}
        </div>
        <button
          onClick={onClose}
          aria-label="Close"
          className="ml-auto text-steel-disabled hover:text-steel-secondary transition-colors"
        >
          <X size={16} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-8 py-6">
        {error && <p className="text-sm text-red-400">{error}</p>}
        {data && data.current.totalSeconds === 0 && (
          <p className="text-sm text-steel-muted">Nothing tracked in this period.</p>
        )}
        {data && data.current.totalSeconds > 0 && <Content {...data} onOpenDay={onOpenDay} />}
      </div>
    </div>
  )
}

function Content({ current, previous, topics, onOpenDay }: Loaded & Pick<Props, 'onOpenDay'>) {
  const perDay = (s: PeriodSummary) => s.totalSeconds / (s.activeDays || 1)
  const sessionsPerDay = (s: PeriodSummary) => s.sessionCount / (s.activeDays || 1)
  const perSession = (s: PeriodSummary) => s.totalSeconds / (s.sessionCount || 1)
  const metrics = [
    { label: 'Total tracked', value: (s: PeriodSummary) => s.totalSeconds, format: formatHours },
    { label: 'Average per active day', value: perDay, format: formatHours },
    {
      label: 'Sessions per active day',
      value: sessionsPerDay,
      format: (n: number) => n.toFixed(1),
    },
    { label: 'Average session', value: perSession, format: formatHours },
  ]
  const longestTask = current.taskBreakdown[0].seconds
  const longestTopic = topics[0]?.seconds ?? 0

  return (
    <div className="space-y-8 max-w-5xl">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {metrics.map(({ label, value, format }) => (
          <div key={label} className="bg-obs-800 rounded-[10px] p-4 border-t-2 border-t-copper/25">
            <div className="text-xs text-steel-secondary mb-1">{label}</div>
            <div className="text-2xl font-bold text-steel-primary">{format(value(current))}</div>
            <div className="text-xs text-steel-muted mt-1">
              {previous.sessionCount > 0
                ? `${format(value(previous))} in the period before`
                : 'No data in the period before'}
            </div>
          </div>
        ))}
      </div>

      {current.longSessions.length > 0 && (
        <Section title="Worth checking">
          <p className="text-xs text-steel-muted mb-2">
            Sessions over 8 hours. The timer may have been left running, which inflates the numbers
            on this page.
          </p>
          {current.longSessions.map((s) => {
            const date = isoToLocalDate(s.startedAt)
            return (
              <button
                key={s.id}
                onClick={() => onOpenDay(date)}
                className="block text-xs text-copper-bright hover:underline py-0.5"
              >
                {formatDay(date)}: {formatHours(elapsedSeconds(s))}
                {s.description && ` (${s.description})`}
              </button>
            )
          })}
        </Section>
      )}

      <Section title="Time per day">
        <DailyChart days={current.days} onOpenDay={onOpenDay} />
      </Section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
        <Section title="Time per task">
          {current.taskBreakdown.map(({ task, seconds, percentage }) => (
            <Bar
              key={task.id}
              label={task.name}
              value={`${formatHours(seconds)} · ${percentage}%`}
              ratio={seconds / longestTask}
              color={task.color ?? '#7B8794'}
            />
          ))}
        </Section>
        <Section title="What took the most time">
          {topics.length === 0 && (
            <p className="text-xs text-steel-muted">No session in this period has a description.</p>
          )}
          {topics.slice(0, TOP_TOPICS).map((t) => (
            <Bar
              key={t.label}
              label={t.label}
              value={formatHours(t.seconds)}
              ratio={t.seconds / longestTopic}
              color="#C87A2B"
            />
          ))}
        </Section>
      </div>

      <Section title="When you work">
        <HoursHeatmap hours={current.hours} />
      </Section>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="text-sm font-medium text-steel-primary mb-3">{title}</h3>
      {children}
    </section>
  )
}

interface BarProps {
  label: string
  value: string
  ratio: number
  color: string
}

function Bar({ label, value, ratio, color }: BarProps) {
  return (
    <div className="mb-3">
      <div className="flex justify-between gap-4 text-xs mb-1">
        <span className="text-steel-secondary truncate" title={label}>
          {label}
        </span>
        <span className="text-steel-muted tabular-nums whitespace-nowrap">{value}</span>
      </div>
      <div
        className="h-2 rounded-r"
        style={{ width: `${Math.max(ratio * 100, 0.5)}%`, backgroundColor: color }}
      />
    </div>
  )
}
