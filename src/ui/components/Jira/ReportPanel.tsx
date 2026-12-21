import { useEffect, useState } from 'react'
import { save } from '@tauri-apps/plugin-dialog'
import { writeTextFile } from '@tauri-apps/plugin-fs'
import { useServices } from '../../../app/providers/AppProvider'
import { ReportedWorklog } from '../../../infrastructure/jira/JiraClient'
import {
  ReportIdentity,
  groupByDay,
  groupByTicket,
  toTimesheetCsv,
} from '../../../domain/timesheet/Report'
import { formatHours } from '../../../shared/duration'
import { ConnectNotice, PanelHeader } from './PanelHeader'

interface Props {
  initialMonth: { year: number; month: number }
  onOpenSettings: () => void
  onClose: () => void
}

export function ReportPanel({ initialMonth, onOpenSettings, onClose }: Props) {
  const { jiraClient, timesheetService } = useServices()
  const [{ year, month }, setMonth] = useState(initialMonth)
  const [entries, setEntries] = useState<ReportedWorklog[] | null>(null)
  const [identity, setIdentity] = useState<ReportIdentity | null>(null)
  const [isConnected, setIsConnected] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const prefix = `${year}-${String(month).padStart(2, '0')}`

  useEffect(() => {
    let isStale = false
    ;(async () => {
      try {
        const connected = (await jiraClient.getAccount()) !== null
        const lastDay = new Date(year, month, 0).getDate()
        const found = connected
          ? await jiraClient.getReport(`${prefix}-01`, `${prefix}-${lastDay}`)
          : []
        if (isStale) return
        setIsConnected(connected)
        setEntries(found)
      } catch (e) {
        if (!isStale) setError(e instanceof Error ? e.message : String(e))
      }
    })()
    return () => {
      isStale = true
    }
  }, [jiraClient, year, month, prefix])

  useEffect(() => {
    timesheetService
      .getReportIdentity()
      .then(setIdentity)
      .catch((e) => setError(String(e)))
  }, [timesheetService])

  function moveMonth(delta: number) {
    setEntries(null)
    setError(null)
    const d = new Date(year, month - 1 + delta, 1)
    setMonth({ year: d.getFullYear(), month: d.getMonth() + 1 })
  }

  async function handleExport() {
    if (!entries || !identity) return
    try {
      const filePath = await save({
        defaultPath: `timesheet_${prefix}.csv`,
        filters: [{ name: 'CSV', extensions: ['csv'] }],
      })
      if (filePath) await writeTextFile(filePath, toTimesheetCsv(entries, identity))
    } catch (e) {
      setError(String(e))
    }
  }

  const isIdentified = Boolean(identity?.person && identity.project)
  const total = (entries ?? []).reduce((sum, e) => sum + e.seconds, 0)
  const days = groupByDay(entries ?? [])
  const heading = 'text-[10px] text-steel-disabled uppercase tracking-widest mb-3 font-medium'
  const card = 'bg-obs-800 border border-obs-500 rounded-[10px]'
  const time = 'font-mono text-steel-primary text-right whitespace-nowrap'

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <PanelHeader
        title="Monthly report"
        period={new Date(year, month - 1, 1).toLocaleDateString('en-US', {
          month: 'long',
          year: 'numeric',
        })}
        onPrev={() => moveMonth(-1)}
        onNext={() => moveMonth(1)}
        onClose={onClose}
      />

      <div className="flex-1 overflow-y-auto px-8 py-6">
        {!isConnected && <ConnectNotice onOpenSettings={onOpenSettings} />}
        {error && <p className="mb-4 text-sm text-red-400">{error}</p>}
        {!entries && !error && <p className="text-sm text-steel-muted">Reading from Jira…</p>}
        {entries && entries.length === 0 && isConnected && (
          <p className="text-sm text-steel-muted">No hours logged in this month.</p>
        )}
        {entries && entries.length > 0 && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-8 items-start">
            <section>
              <p className={heading}>By day</p>
              <div className="space-y-3">
                {days.map((day) => (
                  <div key={day.date} className={card}>
                    <div className="flex justify-between px-3 py-2 text-sm text-steel-primary">
                      {new Date(`${day.date}T12:00:00`).toLocaleDateString('en-US', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                      <span className={time}>{formatHours(day.seconds)}</span>
                    </div>
                    {day.entries.map((e) => (
                      <div
                        key={e.id}
                        className="grid grid-cols-[5.5rem_1fr_auto] gap-3 px-3 py-1.5 text-xs text-steel-secondary border-t border-obs-500"
                      >
                        <span className="font-mono text-steel-muted">{e.issueKey}</span>
                        <span className="truncate" title={e.summary}>
                          {e.comment ? `${e.summary} (${e.comment})` : e.summary}
                        </span>
                        <span className={time}>{formatHours(e.seconds)}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </section>
            <section>
              <p className={heading}>By ticket</p>
              <div className={card}>
                {groupByTicket(entries).map((t) => (
                  <div
                    key={t.issueKey}
                    className="grid grid-cols-[5.5rem_1fr_auto] gap-3 px-3 py-2 text-xs text-steel-secondary border-t border-obs-500 first:border-t-0"
                  >
                    <span className="font-mono text-steel-muted">{t.issueKey}</span>
                    <span className="truncate" title={t.summary}>
                      {t.summary}
                    </span>
                    <span className={time}>{formatHours(t.seconds)}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between px-8 py-4 border-t border-obs-500/60 flex-shrink-0">
        <span className="text-sm text-steel-muted">
          Total <b className="font-mono text-steel-primary">{formatHours(total)}</b> in{' '}
          {days.length} {days.length === 1 ? 'day' : 'days'}
        </span>
        {identity && !isIdentified && (
          <button
            onClick={onOpenSettings}
            className="ml-auto mr-4 text-xs text-copper-bright hover:underline"
          >
            Set who you are and your project to export
          </button>
        )}
        <button
          onClick={handleExport}
          disabled={!isIdentified || !entries || entries.length === 0}
          className="px-4 py-2 text-sm bg-copper hover:bg-copper-bright text-obs-950 font-medium rounded-[10px] transition-colors disabled:opacity-40"
        >
          Export CSV
        </button>
      </div>
    </div>
  )
}
