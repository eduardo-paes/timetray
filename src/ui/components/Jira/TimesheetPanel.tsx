import { useEffect, useState } from 'react'
import { Plus, RefreshCw, X } from 'lucide-react'
import { useServices } from '../../../app/providers/AppProvider'
import { useAppStore } from '../../../app/store/appStore'
import { LoggedElsewhereError, TimesheetRow } from '../../../application/services/TimesheetService'
import { normalizeIssueKey } from '../../../domain/timesheet/Timesheet'
import { formatHours, parseHours } from '../../../shared/duration'
import { daysFrom, formatTime } from '../../../shared/utils'
import { ConnectNotice, PanelHeader } from './PanelHeader'

interface Props {
  date: string
  onSelectDate: (date: string) => void
  onOpenSettings: () => void
  onClose: () => void
}

interface EditableRow extends TimesheetRow {
  startText: string
  timeText: string
  isSelected: boolean
  allowExtra: boolean
  isEdited: boolean
}

function toEditable(row: TimesheetRow): EditableRow {
  return {
    ...row,
    startText: formatTime(row.startedAt),
    timeText: formatHours(row.seconds),
    isSelected: !row.worklogId && row.loggedElsewhere === 0,
    allowExtra: false,
    isEdited: false,
  }
}

function isBlocked(row: EditableRow): boolean {
  return !row.worklogId && row.loggedElsewhere > 0 && !row.allowExtra
}

function isValid(row: EditableRow): boolean {
  return (
    normalizeIssueKey(row.issueKey) !== null &&
    parseHours(row.timeText) !== null &&
    row.startText !== ''
  )
}

export function TimesheetPanel({ date, onSelectDate, onOpenSettings, onClose }: Props) {
  const { timesheetService, jiraClient } = useServices()
  const tasks = useAppStore((s) => s.tasks)
  const [rows, setRows] = useState<EditableRow[]>([])
  const [hasRunning, setHasRunning] = useState(false)
  const [isConnected, setIsConnected] = useState(false)
  const [status, setStatus] = useState<'loading' | 'ready' | 'sending'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [loadCount, setLoadCount] = useState(0)

  useEffect(() => {
    let isStale = false
    ;(async () => {
      try {
        const connected = (await jiraClient.getAccount()) !== null
        const day = await timesheetService.loadDay(date, tasks, connected)
        if (isStale) return
        setIsConnected(connected)
        setRows(day.rows.map(toEditable))
        setHasRunning(day.hasRunning)
        setError(null)
      } catch (e) {
        if (!isStale) setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (!isStale) setStatus('ready')
      }
    })()
    return () => {
      isStale = true
    }
    // Reloading on task changes would discard the edits in the table
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, loadCount])

  function patch(source: string, change: Partial<EditableRow>) {
    setRows((current) => current.map((r) => (r.source === source ? { ...r, ...change } : r)))
  }

  function edit(source: string, change: Partial<EditableRow>) {
    patch(source, { ...change, isEdited: true, isSelected: true, error: null })
  }

  const isBusy = status !== 'ready'
  const selected = rows.filter((r) => r.isSelected && !isBlocked(r))
  const isReadyToSend = isConnected && selected.length > 0 && selected.every(isValid)
  const sum = (list: EditableRow[]) =>
    list.reduce((total, r) => total + (parseHours(r.timeText) ?? 0), 0)

  async function handleSend() {
    setStatus('sending')
    for (const row of selected) {
      const issueKey = normalizeIssueKey(row.issueKey)!
      const seconds = parseHours(row.timeText)!
      const startedAt = new Date(`${date}T${row.startText}:00`).toISOString()
      try {
        const worklogId = await timesheetService.submit(
          date,
          { ...row, issueKey, seconds, startedAt },
          row.allowExtra,
        )
        patch(row.source, {
          issueKey,
          seconds,
          startedAt,
          worklogId,
          isSelected: false,
          isEdited: false,
          isOutdated: false,
          error: null,
        })
      } catch (e) {
        if (e instanceof LoggedElsewhereError) {
          patch(row.source, { loggedElsewhere: e.seconds, isSelected: false })
        } else {
          patch(row.source, { error: e instanceof Error ? e.message : String(e) })
        }
      }
    }
    setStatus('ready')
  }

  function renderStatus(row: EditableRow) {
    if (row.error) return <span className="text-red-400">{row.error}</span>
    if (isBlocked(row)) {
      return (
        <span className="text-copper-bright">
          {formatHours(row.loggedElsewhere)} already in Jira ·{' '}
          <button
            onClick={() => patch(row.source, { allowExtra: true, isSelected: true })}
            className="underline"
          >
            Add anyway
          </button>
        </span>
      )
    }
    if (row.worklogId && row.isOutdated && row.suggestedSeconds > 0) {
      return (
        <span className="text-copper-bright">
          Tracked time changed ·{' '}
          <button
            onClick={() =>
              edit(row.source, { timeText: formatHours(row.suggestedSeconds), isOutdated: false })
            }
            className="underline"
          >
            Use {formatHours(row.suggestedSeconds)}
          </button>
        </span>
      )
    }
    if (row.worklogId) {
      return row.isEdited ? 'Will update' : <span className="text-[#4CAF85]">In Jira</span>
    }
    if (!row.issueKey) return <span className="text-copper-bright">Needs a ticket</span>
    return row.isSelected ? 'Will send' : 'Skipped'
  }

  const thCls = 'px-3 py-2 text-left font-medium'
  const tdCls = 'border-t border-l border-obs-500 first:border-l-0 p-0'
  const inputCls = (invalid: boolean) =>
    `w-full bg-transparent px-3 py-2 text-steel-primary placeholder:text-steel-disabled focus:outline-none focus:bg-obs-700 focus:ring-1 focus:ring-inset focus:ring-copper disabled:text-steel-muted ${
      invalid ? 'ring-1 ring-inset ring-red-500/60' : ''
    }`

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <PanelHeader
        title="Log to Jira"
        period={new Date(`${date}T12:00:00`).toLocaleDateString('en-US', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })}
        onPrev={() => !isBusy && onSelectDate(daysFrom(date, -1))}
        onNext={() => !isBusy && onSelectDate(daysFrom(date, 1))}
        onClose={onClose}
      />

      <div className="flex-1 overflow-y-auto px-8 py-6">
        {status !== 'loading' && !error && !isConnected && (
          <ConnectNotice onOpenSettings={onOpenSettings} />
        )}
        {error && <p className="mb-4 text-sm text-red-400">{error}</p>}
        {hasRunning && (
          <p className="mb-4 text-xs text-steel-muted">
            The running session is not included. Stop it to log its time.
          </p>
        )}

        {status === 'loading' ? (
          <p className="text-sm text-steel-muted">Loading…</p>
        ) : (
          <>
            <div className="border border-obs-500 rounded-[10px] overflow-hidden bg-obs-800">
              <table className="w-full table-fixed text-xs">
                <thead className="text-[10px] uppercase tracking-widest text-steel-muted">
                  <tr>
                    <th className="w-10" aria-label="Send" />
                    <th className={`${thCls} w-32`}>Ticket</th>
                    <th className={`${thCls} w-32`}>Start</th>
                    <th className={`${thCls} w-24`}>Time</th>
                    <th className={thCls}>Comment</th>
                    <th className={`${thCls} w-56`}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.source} className="text-steel-secondary">
                      <td className={`${tdCls} text-center`}>
                        <input
                          type="checkbox"
                          aria-label={`Send ${row.issueKey || row.label || 'row'}`}
                          checked={row.isSelected && !isBlocked(row)}
                          disabled={isBusy || isBlocked(row)}
                          onChange={(e) => patch(row.source, { isSelected: e.target.checked })}
                          className="accent-[#C87A2B]"
                        />
                      </td>
                      <td className={tdCls}>
                        <input
                          aria-label="Ticket"
                          value={row.issueKey}
                          placeholder={row.label ?? 'PROJ-123'}
                          title={
                            row.worklogId
                              ? 'Already in Jira: a worklog cannot move to another ticket'
                              : (row.label ?? undefined)
                          }
                          disabled={isBusy || row.worklogId !== null}
                          onChange={(e) =>
                            edit(row.source, {
                              issueKey: e.target.value,
                              loggedElsewhere: 0,
                              allowExtra: false,
                            })
                          }
                          onBlur={() =>
                            patch(row.source, {
                              issueKey: normalizeIssueKey(row.issueKey) ?? row.issueKey,
                            })
                          }
                          className={`${inputCls(row.isSelected && !normalizeIssueKey(row.issueKey))} font-mono`}
                        />
                      </td>
                      <td className={tdCls}>
                        <input
                          type="time"
                          aria-label="Start"
                          value={row.startText}
                          disabled={isBusy}
                          onChange={(e) => edit(row.source, { startText: e.target.value })}
                          className={`${inputCls(row.startText === '')} [color-scheme:dark]`}
                        />
                      </td>
                      <td className={tdCls}>
                        <input
                          aria-label="Time"
                          value={row.timeText}
                          placeholder="1h 30m"
                          disabled={isBusy}
                          onChange={(e) => edit(row.source, { timeText: e.target.value })}
                          onBlur={() => {
                            const seconds = parseHours(row.timeText)
                            if (seconds) patch(row.source, { timeText: formatHours(seconds) })
                          }}
                          className={`${inputCls(parseHours(row.timeText) === null)} font-mono`}
                        />
                      </td>
                      <td className={tdCls}>
                        <input
                          aria-label="Comment"
                          value={row.comment ?? ''}
                          disabled={isBusy}
                          onChange={(e) => edit(row.source, { comment: e.target.value || null })}
                          className={inputCls(false)}
                        />
                      </td>
                      <td className={`${tdCls} text-steel-muted`}>
                        <div className="flex items-center justify-between gap-2 px-3 py-2">
                          <span>{renderStatus(row)}</span>
                          {row.source.startsWith('manual:') && !row.worklogId && (
                            <button
                              aria-label="Remove row"
                              disabled={isBusy}
                              onClick={() => setRows(rows.filter((r) => r.source !== row.source))}
                              className="hover:text-red-400"
                            >
                              <X size={12} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length === 0 && (
                <p className="px-3 py-6 text-center text-xs text-steel-muted border-t border-obs-500">
                  Nothing to log on this day.
                </p>
              )}
            </div>
            <div className="mt-3 flex gap-4 text-xs text-steel-muted">
              <button
                disabled={isBusy}
                onClick={() => setRows([...rows, { ...toEditable(timesheetService.newRow(date)) }])}
                className="flex items-center gap-1 hover:text-steel-primary"
              >
                <Plus size={12} /> Add row
              </button>
              <button
                disabled={isBusy}
                onClick={() => {
                  setStatus('loading')
                  setLoadCount((n) => n + 1)
                }}
                title="Reads the day again and discards unsent edits"
                className="flex items-center gap-1 hover:text-steel-primary"
              >
                <RefreshCw size={12} /> Reload
              </button>
            </div>
          </>
        )}
      </div>

      <div className="flex items-center justify-between px-8 py-4 border-t border-obs-500/60 flex-shrink-0">
        <span className="text-sm text-steel-muted">
          Day total <b className="font-mono text-steel-primary">{formatHours(sum(rows))}</b>
          <span className="mx-3">·</span>
          Selected <b className="font-mono text-steel-primary">{formatHours(sum(selected))}</b>
        </span>
        <button
          onClick={handleSend}
          disabled={isBusy || !isReadyToSend}
          className="px-4 py-2 text-sm bg-copper hover:bg-copper-bright text-obs-950 font-medium rounded-[10px] transition-colors disabled:opacity-40"
        >
          {status === 'sending' ? 'Sending…' : `Send ${selected.length} to Jira`}
        </button>
      </div>
    </div>
  )
}
