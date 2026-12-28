import { useEffect, useState } from 'react'
import { TrendingUp, Wallet } from 'lucide-react'
import { useAppStore } from '../../../app/store/appStore'
import { useServices } from '../../../app/providers/AppProvider'
import {
  BalanceSettings,
  Bucket,
  buildBalance,
  toSource,
  toTarget,
} from '../../../domain/balance/Balance'
import { DateRange, PeriodKind, periodAround, shiftPeriod } from '../../../domain/balance/Period'
import { WorkSession, elapsedSeconds } from '../../../domain/session/WorkSession'
import { formatHours } from '../../../shared/duration'
import { formatMoney } from '../../../shared/money'
import { isoToLocalDate, todayString } from '../../../shared/utils'
import { useTimer } from '../../hooks/useTimer'
import { formatDay } from '../Dashboard/formatDay'
import { PanelHeader } from '../Jira/PanelHeader'
import { inputCls } from '../Settings/fieldStyles'
import { BalanceChart, ChartMode } from './BalanceChart'
import { RateSource } from './RateSource'
import { RefreshRateButton } from './RefreshRateButton'

const PERIODS: Array<{ kind: PeriodKind; label: string }> = [
  { kind: 'week', label: 'Week' },
  { kind: 'month', label: 'Month' },
  { kind: 'year', label: 'Year' },
  { kind: 'custom', label: 'Custom' },
]

interface Props {
  onOpenDay: (date: string) => void
  onOpenSettings: () => void
  onClose: () => void
}

interface Period {
  kind: PeriodKind
  range: DateRange
}

interface Loaded extends Period {
  settings: BalanceSettings
  sessions: WorkSession[]
}

function formatDate(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function periodTitle({ kind, range }: Period): string {
  if (kind === 'year') return range.from.slice(0, 4)
  if (kind === 'month') {
    return new Date(`${range.from}T12:00:00`).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    })
  }
  if (range.from === range.to) return formatDate(range.from)
  return `${formatDate(range.from)} – ${formatDate(range.to)}`
}

export function BalancePanel({ onOpenDay, onOpenSettings, onClose }: Props) {
  const { sessionService, balanceService } = useServices()
  const tasks = useAppStore((s) => s.tasks)
  const activeSessionId = useAppStore((s) => s.activeSession?.id)
  const today = todayString()
  const [period, setPeriod] = useState<Period>({
    kind: 'month',
    range: periodAround('month', today),
  })
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [rateVersion, setRateVersion] = useState(0)
  // Re-renders every second while a session runs, so the balance grows live
  useTimer()

  const { kind, range } = period
  const isValid = range.from !== '' && range.to !== '' && range.from <= range.to
  const isCurrent = range.from <= today && today <= range.to

  // Runs beside the load below, so a slow network never holds back the saved balance
  useEffect(() => {
    balanceService
      .refreshRate(tasks)
      .then((hasChanged) => hasChanged && setRateVersion((n) => n + 1))
      .catch((e) => console.warn('[TimeTray] Exchange rate refresh failed:', e))
  }, [balanceService, tasks])

  useEffect(() => {
    if (!isValid) return
    let isStale = false
    const previous = shiftPeriod(kind, range, -1)
    Promise.all([
      balanceService.getSettings(tasks),
      sessionService.getSessionsByDateRange(previous.from, range.to),
    ])
      .then(([settings, sessions]) => {
        if (isStale) return
        setData({ kind, range, settings, sessions })
        setError(null)
      })
      .catch((e) => !isStale && setError(String(e)))
    return () => {
      isStale = true
    }
  }, [balanceService, sessionService, tasks, kind, range, isValid, activeSessionId, rateVersion])

  async function refreshRate() {
    if (await balanceService.refreshRate(tasks, true)) setRateVersion((n) => n + 1)
  }

  function selectKind(next: PeriodKind) {
    if (next === 'custom') return setPeriod({ kind: next, range })
    const anchor = isCurrent || !isValid ? today : range.from
    setPeriod({ kind: next, range: periodAround(next, anchor) })
  }

  function move(delta: number) {
    if (isValid) setPeriod({ kind, range: shiftPeriod(kind, range, delta) })
  }

  function openBucket(bucket: Bucket) {
    if (bucket.from === bucket.to) onOpenDay(bucket.from)
    else setPeriod({ kind: 'month', range: periodAround('month', bucket.from) })
  }

  const dateInput = (edge: keyof DateRange, label: string) => (
    <input
      type="date"
      aria-label={label}
      value={range[edge]}
      onChange={(e) => setPeriod({ kind, range: { ...range, [edge]: e.target.value } })}
      className={inputCls}
    />
  )

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <PanelHeader
        title="Balance"
        period={isValid ? periodTitle(period) : 'Choose the dates'}
        onPrev={() => move(-1)}
        onNext={() => move(1)}
        onClose={onClose}
      />

      <div className="flex-1 overflow-y-auto px-8 py-6">
        <div className="max-w-5xl space-y-6">
          <div className="flex flex-wrap items-center gap-3 min-h-8">
            <Segmented
              label="Period"
              options={PERIODS.map((p) => ({ value: p.kind, label: p.label }))}
              value={kind}
              onChange={selectKind}
            />
            {kind === 'custom' && (
              <div className="flex items-center gap-2 text-xs text-steel-muted">
                {dateInput('from', 'From')}
                to
                {dateInput('to', 'To')}
              </div>
            )}
            {kind !== 'custom' && !isCurrent && (
              <button
                onClick={() => setPeriod({ kind, range: periodAround(kind, today) })}
                className="text-xs text-copper-bright hover:underline"
              >
                Back to this {kind}
              </button>
            )}
          </div>

          {error && <p className="text-sm text-red-400">{error}</p>}
          {!isValid && (
            <p className="text-sm text-steel-muted">The start date must not be after the end.</p>
          )}
          {isValid && data && data.settings.hourlyRate <= 0 && (
            <SetupNotice onOpenSettings={onOpenSettings} />
          )}
          {isValid && data && data.settings.hourlyRate > 0 && (
            <Content
              {...data}
              today={today}
              onOpenBucket={openBucket}
              onRefreshRate={refreshRate}
              onOpenDay={onOpenDay}
              onOpenSettings={onOpenSettings}
            />
          )}
        </div>
      </div>
    </div>
  )
}

interface ContentProps extends Loaded {
  today: string
  onOpenBucket: (bucket: Bucket) => void
  onRefreshRate: () => Promise<void>
  onOpenDay: (date: string) => void
  onOpenSettings: () => void
}

function Content(props: ContentProps) {
  const { kind, range, settings, sessions, today } = props
  const tasks = useAppStore((s) => s.tasks)
  const activeSession = useAppStore((s) => s.activeSession)
  const [mode, setMode] = useState<ChartMode>('accumulated')

  const balance = buildBalance(range, sessions, tasks, settings, today)
  const previous = buildBalance(shiftPeriod(kind, range, -1), sessions, tasks, settings, today)
  const { paid, unpaidSeconds, buckets, forecastSeconds } = balance

  const isConverted = settings.sourceCurrency !== settings.targetCurrency
  const money = (seconds: number) =>
    formatMoney(toTarget(seconds, settings), settings.targetCurrency)
  const sourceMoney = (seconds: number) =>
    formatMoney(toSource(seconds, settings), settings.sourceCurrency)

  const isCurrent = range.from <= today && today <= range.to
  const isEarningNow =
    isCurrent && activeSession !== null && (settings.paidTasks[activeSession.taskId] ?? true)
  const periodName = kind === 'custom' ? 'period' : kind
  const longestTask = paid.taskBreakdown[0]?.seconds ?? 0
  const perDay = paid.totalSeconds / (paid.activeDays || 1)

  return (
    <>
      <section className="relative overflow-hidden rounded-[12px] border border-copper/25 bg-gradient-to-br from-copper/15 via-obs-800 to-obs-800 p-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 text-xs text-steel-secondary mb-2">
              {isCurrent ? `Earned so far this ${periodName}` : 'Earned in this period'}
              {isEarningNow && (
                <span className="flex items-center gap-1.5 text-copper-bright">
                  <span className="w-1.5 h-1.5 rounded-full bg-copper-bright animate-pulse" />
                  Earning now
                </span>
              )}
            </div>
            <div className="text-5xl font-mono font-bold tabular-nums tracking-tight text-steel-primary">
              {money(paid.totalSeconds)}
            </div>
            <div className="mt-3 text-xs text-steel-muted tabular-nums">
              {isConverted && (
                <>
                  <span className="text-steel-secondary">{sourceMoney(paid.totalSeconds)}</span>
                  {` · 1 ${settings.sourceCurrency} = ${Number(settings.conversionRate.toPrecision(5))} ${settings.targetCurrency} `}
                  <RefreshRateButton onRefresh={props.onRefreshRate} />
                  {' · '}
                </>
              )}
              {sourceMoney(3600)} per hour ·{' '}
              <button onClick={props.onOpenSettings} className="text-copper-bright hover:underline">
                Change
              </button>
            </div>
            {isConverted && settings.rateUpdatedAt > 0 && (
              <div className="mt-1 text-[10px] text-steel-muted">
                Rate of {formatDay(new Date(settings.rateUpdatedAt).toISOString().slice(0, 10))} ·{' '}
                <RateSource />
              </div>
            )}
          </div>
          {forecastSeconds !== null && (
            <div
              className="w-48"
              title="Assumes you work every weekday left at your average so far"
            >
              <div className="flex items-center gap-1.5 text-xs text-steel-secondary mb-1">
                <TrendingUp size={13} className="text-copper-bright" />
                On track for
              </div>
              <div className="text-xl font-mono font-bold tabular-nums text-steel-primary">
                {money(forecastSeconds)}
              </div>
              <div className="h-1.5 mt-2 rounded-full bg-obs-600 overflow-hidden">
                <div
                  className="h-full rounded-full bg-copper-bright"
                  style={{ width: `${(paid.totalSeconds / forecastSeconds) * 100}%` }}
                />
              </div>
              <div className="mt-1.5 text-[10px] text-steel-muted">
                by {formatDay(range.to)}, at your average so far
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="grid grid-cols-3 gap-3">
        <Tile
          label="Paid time"
          value={formatHours(paid.totalSeconds)}
          note={unpaidSeconds > 0 ? `${formatHours(unpaidSeconds)} not paid` : 'All time is paid'}
        />
        <Tile
          label="Average per worked day"
          value={money(perDay)}
          note={`${formatHours(perDay)} over ${paid.activeDays} ${paid.activeDays === 1 ? 'day' : 'days'}`}
        />
        <Tile
          label={kind === 'custom' ? 'Same length before' : `The ${kind} before`}
          value={money(previous.paid.totalSeconds)}
          note={`${formatHours(previous.paid.totalSeconds)} paid`}
        />
      </div>

      {paid.longSessions.length > 0 && (
        <div className="px-4 py-3 rounded-[10px] bg-copper/10 border border-copper/40 text-xs text-steel-secondary">
          Paid sessions over 8 hours. If the timer was left running, this balance is too high.
          <div className="flex flex-wrap gap-x-4 mt-1.5">
            {paid.longSessions.map((s) => {
              const date = isoToLocalDate(s.startedAt)
              return (
                <button
                  key={s.id}
                  onClick={() => props.onOpenDay(date)}
                  className="text-copper-bright hover:underline"
                >
                  {formatDay(date)}: {formatHours(elapsedSeconds(s))}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {paid.totalSeconds === 0 ? (
        <p className="text-sm text-steel-muted">No paid time tracked in this period.</p>
      ) : (
        <>
          <section>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-steel-primary">Earnings</h3>
              <Segmented
                label="Chart"
                options={[
                  { value: 'accumulated', label: 'Accumulated' },
                  {
                    value: 'each',
                    label: buckets[0].from === buckets[0].to ? 'Per day' : 'Per month',
                  },
                ]}
                value={mode}
                onChange={setMode}
              />
            </div>
            <BalanceChart
              key={`${range.from}:${range.to}`}
              balance={balance}
              settings={settings}
              mode={mode}
              today={today}
              onOpen={props.onOpenBucket}
            />
          </section>

          <section>
            <h3 className="text-sm font-medium text-steel-primary mb-3">Earnings per task</h3>
            {paid.taskBreakdown.map(({ task, seconds, percentage }) => (
              <div key={task.id} className="mb-3">
                <div className="flex justify-between gap-4 text-xs mb-1">
                  <span className="text-steel-secondary truncate">{task.name}</span>
                  <span className="text-steel-muted tabular-nums whitespace-nowrap">
                    <b className="text-steel-primary">{money(seconds)}</b> · {formatHours(seconds)}{' '}
                    · {percentage}%
                  </span>
                </div>
                <div
                  className="h-2 rounded-r"
                  style={{
                    width: `${Math.max((seconds / longestTask) * 100, 0.5)}%`,
                    backgroundColor: task.color ?? '#7B8794',
                  }}
                />
              </div>
            ))}
          </section>
        </>
      )}
    </>
  )
}

function SetupNotice({ onOpenSettings }: { onOpenSettings: () => void }) {
  return (
    <div className="flex flex-col items-center text-center py-16">
      <div className="w-14 h-14 mb-4 rounded-full bg-copper/10 border border-copper/40 flex items-center justify-center">
        <Wallet size={24} className="text-copper-bright" />
      </div>
      <h3 className="text-base font-semibold text-steel-primary">How much is your hour worth?</h3>
      <p className="mt-1 mb-5 max-w-sm text-sm text-steel-muted">
        Set your hourly rate and currencies to turn the time you already tracked into a balance.
      </p>
      <button
        onClick={onOpenSettings}
        className="px-4 py-2 text-sm bg-copper hover:bg-copper-bright text-obs-950 font-medium rounded-[10px] transition-colors"
      >
        Set my hourly rate
      </button>
    </div>
  )
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="bg-obs-800 rounded-[10px] p-4 border-t-2 border-t-copper/25">
      <div className="text-xs text-steel-secondary mb-1">{label}</div>
      <div className="text-xl font-bold tabular-nums text-steel-primary">{value}</div>
      <div className="text-xs text-steel-muted mt-1">{note}</div>
    </div>
  )
}

interface SegmentedProps<T extends string> {
  label: string
  options: Array<{ value: T; label: string }>
  value: T
  onChange: (value: T) => void
}

function Segmented<T extends string>({ label, options, value, onChange }: SegmentedProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex gap-0.5 p-0.5 rounded-[10px] bg-obs-800 border border-obs-500"
    >
      {options.map((option) => (
        <button
          key={option.value}
          onClick={() => onChange(option.value)}
          aria-pressed={option.value === value}
          className={`px-3 py-1 text-xs rounded-[8px] transition-colors ${
            option.value === value
              ? 'bg-copper/20 text-copper-bright'
              : 'text-steel-muted hover:text-steel-primary'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
