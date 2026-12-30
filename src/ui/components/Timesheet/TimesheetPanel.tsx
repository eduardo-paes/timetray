import { useEffect, useMemo, useState } from 'react'
import { save } from '@tauri-apps/plugin-dialog'
import { writeTextFile } from '@tauri-apps/plugin-fs'
import { ChevronLeft, ChevronRight, Download, RefreshCw, X } from 'lucide-react'
import { useServices } from '../../../app/providers/AppProvider'
import { DateRange, periodAround, shiftPeriod } from '../../../domain/balance/Period'
import { longSessions } from '../../../domain/timesheet/Grid'
import { ReportIdentity, toTimesheetCsv } from '../../../domain/timesheet/Report'
import { elapsedSeconds } from '../../../domain/session/WorkSession'
import { formatHours } from '../../../shared/duration'
import { daysFrom, formatDay, isoToLocalDate, todayString } from '../../../shared/utils'
import { ConnectNotice } from '../Jira/PanelHeader'
import { DayTable } from './DayTable'
import { Summary } from './Summary'
import { WeekGrid } from './WeekGrid'
import { useTimesheet } from './useTimesheet'

export type TimesheetKind = 'day' | 'week' | 'month'

const KINDS: Array<{ kind: TimesheetKind; label: string }> = [
  { kind: 'day', label: 'Day' },
  { kind: 'week', label: 'Week' },
  { kind: 'month', label: 'Month' },
]
const UNDO_MS = 8000

interface Props {
  kind: TimesheetKind
  date: string
  onChangeKind: (kind: TimesheetKind) => void
  onSelectDate: (date: string) => void
  /** Opens the day on Home, where its sessions can be fixed. */
  onOpenSessions: (date: string) => void
  onOpenSettings: () => void
  onClose: () => void
}

function rangeOf(kind: TimesheetKind, date: string): DateRange {
  return kind === 'day' ? { from: date, to: date } : periodAround(kind, date)
}

function title(kind: TimesheetKind, { from, to }: DateRange): string {
  const d = (date: string, options: Intl.DateTimeFormatOptions) =>
    new Date(`${date}T12:00:00`).toLocaleDateString('en-US', options)
  if (kind === 'day')
    return d(from, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  if (kind === 'month') return d(from, { month: 'long', year: 'numeric' })
  const sameYear = from.slice(0, 4) === to.slice(0, 4)
  return `${d(from, { day: 'numeric', month: 'short', ...(!sameYear && { year: 'numeric' }) })} – ${d(to, { day: 'numeric', month: 'short', year: 'numeric' })}`
}

export function TimesheetPanel(props: Props) {
  const { kind, date } = props
  const { timesheetService } = useServices()
  const range = useMemo(() => rangeOf(kind, date), [kind, date])
  const sheet = useTimesheet(range)
  const { data, grid, dates, undo, dismissUndo } = sheet
  const [identity, setIdentity] = useState<ReportIdentity | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const today = todayString()
  const isConnected = data?.isConnected ?? true

  useEffect(() => {
    timesheetService.getReportIdentity().then(setIdentity, (e) => setExportError(String(e)))
  }, [timesheetService])

  useEffect(() => {
    if (!undo) return
    const timer = setTimeout(dismissUndo, UNDO_MS)
    return () => clearTimeout(timer)
  }, [undo, dismissUndo])

  function move(delta: number) {
    if (kind === 'day') props.onSelectDate(daysFrom(date, delta))
    else if (kind === 'week') props.onSelectDate(daysFrom(date, 7 * delta))
    else props.onSelectDate(shiftPeriod('month', range, delta).from)
  }

  function openDay(day: string) {
    props.onSelectDate(day)
    props.onChangeKind('day')
  }

  async function handleExport() {
    if (!data || !identity) return
    const entries = data.worklogs.map((w) => ({ ...w, summary: data.summaries[w.issueKey] ?? '' }))
    const name = kind === 'month' ? range.from.slice(0, 7) : `${range.from}_${range.to}`
    try {
      const filePath = await save({
        defaultPath: `timesheet_${name}.csv`,
        filters: [{ name: 'CSV', extensions: ['csv'] }],
      })
      if (filePath) await writeTextFile(filePath, toTimesheetCsv(entries, identity))
    } catch (e) {
      setExportError(String(e))
    }
  }

  const isIdentified = Boolean(identity?.person && identity.project)
  const containsToday = range.from <= today && today <= range.to
  const forgotten = data ? longSessions(data.sessions) : []
  const navCls =
    'p-1.5 rounded-[6px] text-steel-muted hover:text-steel-primary hover:bg-obs-800 transition-colors'
  const toolCls =
    'flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-xs text-steel-muted hover:text-steel-primary hover:bg-obs-800 transition-colors disabled:opacity-40 disabled:pointer-events-none'

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="flex items-center gap-5 px-8 py-4 border-b border-obs-500/60 shrink-0">
        <h2 className="text-lg font-semibold text-steel-primary">Timesheet</h2>

        <div
          role="group"
          aria-label="Period"
          className="flex p-0.5 rounded-[9px] bg-obs-800 border border-obs-500"
        >
          {KINDS.map((k) => (
            <button
              key={k.kind}
              onClick={() => props.onChangeKind(k.kind)}
              aria-pressed={k.kind === kind}
              className={`px-3 py-1 text-xs rounded-[7px] transition-colors ${
                k.kind === kind
                  ? 'bg-copper/15 text-copper-bright'
                  : 'text-steel-muted hover:text-steel-primary'
              }`}
            >
              {k.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <button onClick={() => move(-1)} aria-label="Previous" className={navCls}>
            <ChevronLeft size={16} />
          </button>
          <span className="min-w-52 text-center text-sm text-steel-secondary">
            {title(kind, range)}
          </span>
          <button onClick={() => move(1)} aria-label="Next" className={navCls}>
            <ChevronRight size={16} />
          </button>
          {!containsToday && (
            <button
              onClick={() => props.onSelectDate(today)}
              className="ml-1 text-xs text-copper-bright hover:underline"
            >
              Today
            </button>
          )}
        </div>

        <div className="ml-auto flex items-center gap-1">
          <button
            onClick={sheet.reload}
            disabled={sheet.isLoading || sheet.isRefreshing || sheet.bulk !== null}
            title="Read the period again from Jira"
            className={toolCls}
          >
            <RefreshCw
              size={13}
              className={sheet.isLoading || sheet.isRefreshing ? 'animate-spin' : ''}
            />
            Reload
          </button>
          {identity && !isIdentified ? (
            <button
              onClick={props.onOpenSettings}
              title="The CSV needs who you are and your project, set in Settings"
              className={toolCls}
            >
              <Download size={13} />
              Set up CSV export
            </button>
          ) : (
            <button
              onClick={handleExport}
              disabled={!data || data.worklogs.length === 0}
              title="One line per day and ticket, from what is in Jira"
              className={toolCls}
            >
              <Download size={13} />
              Export CSV
            </button>
          )}
          <button
            onClick={props.onClose}
            aria-label="Close"
            className="ml-2 text-steel-disabled hover:text-steel-secondary transition-colors"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-8 py-6 space-y-4">
        {!isConnected && <ConnectNotice onOpenSettings={props.onOpenSettings} />}
        {sheet.error && <p className="text-sm text-red-400">{sheet.error}</p>}
        {exportError && <p className="text-sm text-red-400">{exportError}</p>}

        {sheet.isLoading && !grid && (
          <p className="py-12 text-center text-sm text-steel-muted">Reading from Jira…</p>
        )}

        {data && grid && (
          <>
            <Summary
              sheet={sheet}
              grid={grid}
              dates={dates}
              sessions={data.sessions}
              isConnected={isConnected}
              onOpenDay={openDay}
            />

            {(data.hasRunning || forgotten.length > 0) && (
              <div className="space-y-1 text-xs text-steel-muted">
                {data.hasRunning && <p>The running session is left out until it stops.</p>}
                {forgotten.map((s) => {
                  const day = isoToLocalDate(s.startedAt)
                  return (
                    <p key={s.id}>
                      A session of {formatHours(elapsedSeconds(s))} on {formatDay(day)} may have
                      been left running.{' '}
                      <button
                        onClick={() => props.onOpenSessions(day)}
                        className="text-copper-bright hover:underline"
                      >
                        Check it on Home
                      </button>
                    </p>
                  )
                })}
              </div>
            )}

            {grid.rows.length === 0 && !isConnected ? (
              <p className="py-12 text-center text-sm text-steel-muted">
                Nothing tracked in this period.
              </p>
            ) : kind === 'day' ? (
              <DayTable
                key={date}
                sheet={sheet}
                grid={grid}
                date={date}
                isConnected={isConnected}
              />
            ) : (
              <WeekGrid
                sheet={sheet}
                grid={grid}
                dates={dates}
                isConnected={isConnected}
                onOpenDay={openDay}
              />
            )}

            {isConnected && (
              <p className="text-[11px] text-steel-disabled">
                Changes go to Jira as soon as you leave a cell. Type 2, 1.5, 1:30 or 1h30. Faded
                values and copper dots are tracked time not in Jira yet: press Enter to send. Empty
                a cell to delete its time.
              </p>
            )}
          </>
        )}
      </div>

      {undo && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-4 rounded-[10px] border border-obs-500 bg-obs-700 px-4 py-2.5 text-sm text-steel-secondary shadow-lg shadow-black/40"
        >
          Deleted {undo.label} from Jira
          <button
            onClick={() => sheet.restore(undo)}
            className="font-medium text-copper-bright hover:underline"
          >
            Undo
          </button>
        </div>
      )}
    </div>
  )
}
