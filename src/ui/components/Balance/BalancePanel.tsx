import { useEffect, useState } from 'react'
import { TrendingUp, Wallet } from 'lucide-react'
import { useServices } from '../../../app/providers/AppProvider'
import {
  BalanceSettings,
  Bucket,
  buildBalance,
  toSource,
  toTarget,
} from '../../../domain/balance/Balance'
import { DateRange, PeriodKind, periodAround, shiftPeriod } from '../../../domain/balance/Period'
import { ReportedWorklog } from '../../../infrastructure/jira/JiraClient'
import { formatHours } from '../../../shared/duration'
import { formatMoney } from '../../../shared/money'
import { formatDay, todayString } from '../../../shared/utils'
import { ConnectNotice, PanelHeader } from '../Jira/PanelHeader'
import { inputCls } from '../Settings/fieldStyles'
import { BalanceChart, ChartMode } from './BalanceChart'
import { RateSource } from './RateSource'
import { RefreshRateButton } from './RefreshRateButton'

const MAX_TICKETS = 10
// Jira is asked once per ticket, so wait until the user is done typing a date
const TYPING_DELAY_MS = 600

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

interface Report {
  /** Compared by reference: a report of any other period is outdated. */
  period: Period
  isConnected: boolean
  entries: ReportedWorklog[]
  error: string | null
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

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
  const { jiraClient, balanceService } = useServices()
  const today = todayString()
  const [period, setPeriod] = useState<Period>({
    kind: 'month',
    range: periodAround('month', today),
  })
  const [settings, setSettings] = useState<BalanceSettings | null>(null)
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [report, setReport] = useState<Report | null>(null)
  const [previous, setPrevious] = useState<Report | null>(null)
  const [mode, setMode] = useState<ChartMode>('accumulated')

  const { kind, range } = period
  const isValid = range.from !== '' && range.to !== '' && range.from <= range.to
  const isCurrent = range.from <= today && today <= range.to

  const hasRate = settings !== null && settings.hourlyRate > 0
  const current = report?.period === period ? report : null

  useEffect(() => {
    const load = () => balanceService.getSettings().then(setSettings)
    load().catch((e) => setSettingsError(String(e)))
    // Runs beside the first load, so a slow network never holds back the saved settings
    balanceService
      .refreshRate()
      .then((hasChanged) => (hasChanged ? load() : undefined))
      .catch((e) => console.warn('[TimeTray] Exchange rate refresh failed:', e))
  }, [balanceService])

  useEffect(() => {
    if (!isValid || !hasRate) return
    const { kind, range } = period
    let isStale = false

    async function read({ from, to }: DateRange): Promise<Report> {
      try {
        const isConnected = (await jiraClient.getAccount()) !== null
        const entries = isConnected ? await jiraClient.getReport(from, to) : []
        return { period, isConnected, entries, error: null }
      } catch (e) {
        return { period, isConnected: true, entries: [], error: messageOf(e) }
      }
    }

    async function load() {
      // The last copy read shows while Jira answers
      const saved = jiraClient.cachedReport(range.from, range.to)
      if (saved) setReport({ period, isConnected: true, entries: saved, error: null })
      const found = await read(range)
      if (isStale) return
      if (saved && found.error) return
      setReport(found)
      if (!found.isConnected || found.error) return
      // Only a comparison, so it must not delay the period the user asked for
      const before = await read(shiftPeriod(kind, range, -1))
      if (!isStale) setPrevious(before)
    }

    const timer = setTimeout(load, kind === 'custom' ? TYPING_DELAY_MS : 0)
    return () => {
      isStale = true
      clearTimeout(timer)
    }
  }, [jiraClient, period, isValid, hasRate])

  async function refreshRate() {
    if (await balanceService.refreshRate(true)) setSettings(await balanceService.getSettings())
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

          {settingsError && <p className="text-sm text-red-400">{settingsError}</p>}
          {!isValid && (
            <p className="text-sm text-steel-muted">The start date must not be after the end.</p>
          )}
          {isValid && settings && !hasRate && <SetupNotice onOpenSettings={onOpenSettings} />}
          {isValid && hasRate && !current && (
            <p className="text-sm text-steel-muted">Reading from Jira…</p>
          )}
          {isValid && current?.error && (
            <p className="text-sm text-red-400">
              {current.error}{' '}
              <button
                onClick={() => setPeriod({ ...period })}
                className="text-copper-bright hover:underline"
              >
                Try again
              </button>
            </p>
          )}
          {isValid && current && !current.isConnected && (
            <ConnectNotice onOpenSettings={onOpenSettings} />
          )}
          {isValid && hasRate && current?.isConnected && !current.error && (
            <Content
              {...period}
              settings={settings}
              entries={current.entries}
              previous={previous?.period === period ? previous : null}
              today={today}
              mode={mode}
              onChangeMode={setMode}
              onOpenBucket={openBucket}
              onRefreshRate={refreshRate}
              onOpenSettings={onOpenSettings}
            />
          )}
        </div>
      </div>
    </div>
  )
}

interface ContentProps extends Period {
  settings: BalanceSettings
  entries: ReportedWorklog[]
  /** null while it is still being read. */
  previous: Report | null
  today: string
  mode: ChartMode
  onChangeMode: (mode: ChartMode) => void
  onOpenBucket: (bucket: Bucket) => void
  onRefreshRate: () => Promise<void>
  onOpenSettings: () => void
}

function Content(props: ContentProps) {
  const { kind, range, settings, entries, previous, today, mode } = props
  const [isShowingAll, setIsShowingAll] = useState(false)

  const balance = buildBalance(range, entries, today)
  const { totalSeconds, activeDays, tickets, buckets, forecastSeconds } = balance
  const previousSeconds = (previous?.entries ?? []).reduce((sum, e) => sum + e.seconds, 0)

  const isConverted = settings.sourceCurrency !== settings.targetCurrency
  const money = (seconds: number) =>
    formatMoney(toTarget(seconds, settings), settings.targetCurrency)
  const sourceMoney = (seconds: number) =>
    formatMoney(toSource(seconds, settings), settings.sourceCurrency)

  const isCurrent = range.from <= today && today <= range.to
  const periodName = kind === 'custom' ? 'period' : kind
  const perDay = totalSeconds / (activeDays || 1)
  const shownTickets = isShowingAll ? tickets : tickets.slice(0, MAX_TICKETS)

  return (
    <>
      <section className="relative overflow-hidden rounded-[12px] border border-copper/25 bg-linear-to-br from-copper/15 via-obs-800 to-obs-800 p-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="text-xs text-steel-secondary mb-2">
              {isCurrent ? `Earned so far this ${periodName}` : 'Earned in this period'}
            </div>
            <div className="text-5xl font-mono font-bold tabular-nums tracking-tight text-steel-primary">
              {money(totalSeconds)}
            </div>
            <div className="mt-3 text-xs text-steel-muted tabular-nums">
              {isConverted && (
                <>
                  <span className="text-steel-secondary">{sourceMoney(totalSeconds)}</span>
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
                  style={{ width: `${(totalSeconds / forecastSeconds) * 100}%` }}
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
          label="Logged in Jira"
          value={formatHours(totalSeconds)}
          note={`${tickets.length} ${tickets.length === 1 ? 'ticket' : 'tickets'}`}
        />
        <Tile
          label="Average per worked day"
          value={money(perDay)}
          note={`${formatHours(perDay)} over ${activeDays} ${activeDays === 1 ? 'day' : 'days'}`}
        />
        <Tile
          label={kind === 'custom' ? 'Same length before' : `The ${kind} before`}
          value={previous && !previous.error ? money(previousSeconds) : '–'}
          note={
            previous
              ? (previous.error ?? `${formatHours(previousSeconds)} logged`)
              : 'Reading from Jira…'
          }
        />
      </div>

      {totalSeconds === 0 ? (
        <p className="text-sm text-steel-muted">No hours logged in Jira in this period.</p>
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
                onChange={props.onChangeMode}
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
            <h3 className="text-sm font-medium text-steel-primary mb-3">Earnings per ticket</h3>
            {shownTickets.map(({ issueKey, summary, seconds }) => (
              <div key={issueKey} className="mb-3">
                <div className="flex justify-between gap-4 text-xs mb-1">
                  <span className="text-steel-secondary truncate" title={summary}>
                    <span className="font-mono text-steel-muted mr-2">{issueKey}</span>
                    {summary}
                  </span>
                  <span className="text-steel-muted tabular-nums whitespace-nowrap">
                    <b className="text-steel-primary">{money(seconds)}</b> · {formatHours(seconds)}{' '}
                    · {Math.round((seconds / totalSeconds) * 100)}%
                  </span>
                </div>
                <div
                  className="h-2 rounded-r bg-copper"
                  style={{ width: `${Math.max((seconds / tickets[0].seconds) * 100, 0.5)}%` }}
                />
              </div>
            ))}
            {tickets.length > MAX_TICKETS && (
              <button
                onClick={() => setIsShowingAll(!isShowingAll)}
                className="text-xs text-copper-bright hover:underline"
              >
                {isShowingAll ? 'Show fewer' : `Show all ${tickets.length} tickets`}
              </button>
            )}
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
        Set your hourly rate and currencies to turn the hours you logged in Jira into a balance.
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
