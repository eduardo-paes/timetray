import { useEffect, useRef } from 'react'
import { CheckCheck } from 'lucide-react'
import { Grid, GridRow, waitingSeconds } from '../../../domain/timesheet/Grid'
import { formatCompact, formatHours } from '../../../shared/duration'
import { formatDay, todayString } from '../../../shared/utils'
import { describeCell, isWeekend, weekdayShort } from './cells'
import { RowHeader } from './RowHeader'
import { AddTicket } from './AddTicket'
import { TimeInput } from './TimeInput'
import { Timesheet, cellKey } from './useTimesheet'

interface Props {
  sheet: Timesheet
  grid: Grid
  dates: string[]
  isConnected: boolean
  onOpenDay: (date: string) => void
}

export function WeekGrid({ sheet, grid, dates, isConnected, onOpenDay }: Props) {
  const today = todayString()
  const isMonth = dates.length > 7
  const todayRef = useRef<HTMLTableCellElement>(null)

  // A month does not fit: start where the user is working
  useEffect(() => {
    if (isMonth) todayRef.current?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [dates, isMonth])
  const isLocked = !isConnected || sheet.bulk !== null
  const cellW = isMonth ? 'min-w-[3.25rem]' : 'min-w-[4.25rem]'
  const columnCls = (date: string) =>
    date === today ? 'bg-copper/[0.06]' : isWeekend(date) ? 'bg-obs-900/60' : ''
  const stickyLeft = 'sticky left-0 z-10 bg-obs-800'
  const border = 'border-t border-obs-500'
  const rowWaiting = (row: GridRow) =>
    dates.reduce((sum, d) => sum + waitingSeconds(row.cells[d]), 0)

  return (
    <div className="overflow-auto rounded-[12px] border border-obs-500 bg-obs-800">
      <table className="w-full border-separate border-spacing-0 text-xs">
        <thead className="sticky top-0 z-20 bg-obs-800">
          <tr className="text-steel-muted">
            <th
              className={`${stickyLeft} z-30 w-64 min-w-64 max-w-64 px-4 py-2 text-left text-[10px] font-medium uppercase tracking-widest`}
            >
              Ticket
            </th>
            {dates.map((date) => {
              const waiting = grid.dayPending[date]
              return (
                <th
                  key={date}
                  ref={date === today ? todayRef : undefined}
                  className={`${cellW} p-0 font-normal ${columnCls(date)}`}
                >
                  <button
                    onClick={() => onOpenDay(date)}
                    title={`Open ${formatDay(date)}`}
                    className={`w-full px-1 pt-2 pb-1 leading-tight hover:text-steel-primary ${
                      date === today ? 'text-copper-bright' : ''
                    }`}
                  >
                    <span className="block text-[10px] uppercase tracking-wider">
                      {isMonth ? weekdayShort(date).slice(0, 2) : weekdayShort(date)}
                    </span>
                    <span className="block text-sm font-medium tabular-nums">
                      {Number(date.slice(8))}
                    </span>
                  </button>
                  <div className="h-5 flex items-center justify-center">
                    {waiting > 0 && isConnected && (
                      <button
                        onClick={() => sheet.acceptAll(date)}
                        disabled={isLocked}
                        title={`Send ${formatHours(waiting)} tracked on ${formatDay(date)}`}
                        className="flex items-center gap-0.5 rounded px-1 text-[10px] text-copper-bright hover:bg-copper/15 disabled:opacity-40"
                      >
                        <CheckCheck size={11} />
                        {!isMonth && formatCompact(waiting)}
                      </button>
                    )}
                  </div>
                </th>
              )
            })}
            <th className="w-20 px-3 text-right text-[10px] font-medium uppercase tracking-widest">
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {grid.rows.map((row, r) => (
            <tr key={row.key} className="group">
              <th
                className={`${stickyLeft} ${border} px-4 py-1.5 text-left font-normal group-hover:bg-obs-700`}
              >
                <div className="w-56">
                  <RowHeader row={row} sheet={sheet} disabled={isLocked} />
                </div>
              </th>
              {dates.map((date, c) => {
                const cell = row.cells[date]
                return (
                  <td
                    key={date}
                    className={`${border} border-l border-l-obs-500/50 p-0 ${columnCls(date)} group-hover:bg-obs-700/50`}
                  >
                    <TimeInput
                      seconds={cell.seconds}
                      ghost={cell.worklogs.length === 0 ? (cell.pending?.seconds ?? null) : null}
                      hasWaiting={cell.worklogs.length > 0 && (!!cell.pending || !!cell.outdated)}
                      isSplit={cell.worklogs.length > 1}
                      status={sheet.statuses[cellKey(row, date)]}
                      disabled={isLocked}
                      position={[r, c]}
                      label={`${row.issueKey ?? row.label} on ${formatDay(date)}`}
                      title={describeCell(cell)}
                      onCommit={(seconds) => sheet.commit(row, date, seconds)}
                      onAccept={() => sheet.accept(row, date)}
                    />
                  </td>
                )
              })}
              <td
                className={`${border} border-l border-l-obs-500/50 px-3 text-right font-mono tabular-nums group-hover:bg-obs-700/50`}
              >
                <span className="text-steel-primary">
                  {row.seconds > 0 && formatCompact(row.seconds)}
                </span>
                {rowWaiting(row) > 0 && (
                  <span className="block text-[10px] text-copper/80">
                    +{formatCompact(rowWaiting(row))}
                  </span>
                )}
              </td>
            </tr>
          ))}
          {isConnected && (
            <tr>
              <td className={`${stickyLeft} ${border} px-4 py-1.5`}>
                <div className="w-56">
                  <AddTicket sheet={sheet} disabled={isLocked} />
                </div>
              </td>
              <td colSpan={dates.length + 1} className={border} />
            </tr>
          )}
        </tbody>
        <tfoot className="sticky bottom-0 z-20 bg-obs-900">
          <tr className="font-mono tabular-nums">
            <th
              className={`${stickyLeft} bg-obs-900 border-t border-obs-400 px-4 py-2 text-left font-sans text-[10px] font-medium uppercase tracking-widest text-steel-muted`}
            >
              Total
            </th>
            {dates.map((date) => (
              <td
                key={date}
                className={`border-t border-obs-400 px-1 py-2 text-center ${columnCls(date)}`}
              >
                <span
                  className={
                    grid.daySeconds[date] > 0 ? 'text-steel-primary' : 'text-steel-disabled'
                  }
                >
                  {grid.daySeconds[date] > 0 ? formatCompact(grid.daySeconds[date]) : '–'}
                </span>
              </td>
            ))}
            <td className="border-t border-obs-400 px-3 py-2 text-right text-steel-primary font-medium">
              {formatCompact(grid.seconds)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
