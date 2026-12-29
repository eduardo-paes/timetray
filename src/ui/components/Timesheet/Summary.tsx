import { ReactNode } from 'react'
import { Send } from 'lucide-react'
import { isWeekday } from '../../../domain/balance/Period'
import { WorkSession, elapsedSeconds } from '../../../domain/session/WorkSession'
import { Grid } from '../../../domain/timesheet/Grid'
import { formatHours } from '../../../shared/duration'
import { formatDay, todayString } from '../../../shared/utils'
import { Timesheet } from './useTimesheet'

interface Props {
  sheet: Timesheet
  grid: Grid
  dates: string[]
  sessions: WorkSession[]
  isConnected: boolean
  onOpenDay: (date: string) => void
}

export function Summary({ sheet, grid, dates, sessions, isConnected, onOpenDay }: Props) {
  const today = todayString()
  const loggedDays = dates.filter((d) => grid.daySeconds[d] > 0).length
  const tracked = sessions.reduce((sum, s) => sum + (s.endedAt ? elapsedSeconds(s) : 0), 0)
  const missing = dates.filter((d) => d < today && isWeekday(d) && grid.daySeconds[d] === 0)
  const isDay = dates.length === 1
  const worklogCount = grid.rows.reduce(
    (sum, r) => sum + Object.values(r.cells).reduce((n, c) => n + c.worklogs.length, 0),
    0,
  )

  return (
    <div className="grid grid-cols-4 rounded-[12px] border border-obs-500 bg-obs-800 divide-x divide-obs-500/70">
      <Stat label="In Jira" value={formatHours(grid.seconds)}>
        {isDay
          ? `${worklogCount} ${worklogCount === 1 ? 'worklog' : 'worklogs'}`
          : loggedDays > 0
            ? `${loggedDays} ${loggedDays === 1 ? 'day' : 'days'} · ${formatHours(grid.seconds / loggedDays)} a day`
            : 'Nothing logged yet'}
      </Stat>

      <Stat
        label="Not in Jira yet"
        value={formatHours(grid.pendingSeconds)}
        accent={grid.pendingCount > 0}
      >
        {grid.pendingCount === 0 ? (
          'All tracked time is in Jira'
        ) : sheet.sendableCount === 0 ? (
          'Type a ticket for the time without one'
        ) : sheet.bulk ? (
          `Sending ${sheet.bulk.done} of ${sheet.bulk.total}…`
        ) : (
          <button
            onClick={() => sheet.acceptAll()}
            disabled={!isConnected}
            className="inline-flex items-center gap-1.5 text-copper-bright hover:underline disabled:opacity-40 disabled:no-underline"
          >
            <Send size={11} />
            Send all ({sheet.sendableCount})
          </button>
        )}
      </Stat>

      <Stat label="Tracked" value={formatHours(tracked)}>
        {tracked > 0 ? 'In TimeTray, before rounding' : 'Nothing tracked'}
      </Stat>

      {isDay ? (
        <Stat label="Tickets" value={String(grid.rows.filter((r) => r.issueKey).length)}>
          {grid.rows.some((r) => !r.issueKey)
            ? 'Some time still needs a ticket'
            : 'All time has a ticket'}
        </Stat>
      ) : (
        <Stat
          label="Weekdays without hours"
          value={String(missing.length)}
          accent={missing.length > 0}
        >
          {missing.length === 0
            ? 'None so far'
            : missing.slice(0, 3).map((d, i) => (
                <span key={d}>
                  {i > 0 && ', '}
                  <button
                    onClick={() => onOpenDay(d)}
                    className="hover:text-steel-primary hover:underline"
                  >
                    {formatDay(d)}
                  </button>
                </span>
              ))}
          {missing.length > 3 && ` +${missing.length - 3}`}
        </Stat>
      )}
    </div>
  )
}

function Stat(props: { label: string; value: string; accent?: boolean; children: ReactNode }) {
  return (
    <div className="px-4 py-3 min-w-0">
      <div className="text-[10px] uppercase tracking-widest text-steel-muted">{props.label}</div>
      <div
        className={`mt-0.5 text-xl font-semibold tabular-nums ${
          props.accent ? 'text-copper-bright' : 'text-steel-primary'
        }`}
      >
        {props.value}
      </div>
      <div className="mt-0.5 truncate text-xs text-steel-muted">{props.children}</div>
    </div>
  )
}
