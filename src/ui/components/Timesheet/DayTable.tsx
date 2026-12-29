import { ReactNode, useState } from 'react'
import { Check, Plus, Trash2 } from 'lucide-react'
import { Grid, GridCell, GridRow, Suggestion, Worklog } from '../../../domain/timesheet/Grid'
import { formatHours } from '../../../shared/duration'
import { formatTime } from '../../../shared/utils'
import { atTime, describeCell } from './cells'
import { AddTicket } from './AddTicket'
import { RowHeader } from './RowHeader'
import { TimeInput } from './TimeInput'
import { CellStatus, Timesheet, cellKey } from './useTimesheet'
import { useSyncedState } from '../../hooks/useSyncedState'

interface Props {
  sheet: Timesheet
  grid: Grid
  date: string
  isConnected: boolean
}

const fieldCls =
  'w-full h-full min-h-9 bg-transparent px-3 text-steel-primary placeholder:text-steel-disabled focus:outline-hidden focus:bg-obs-700 focus:ring-1 focus:ring-inset focus:ring-copper disabled:cursor-default'
const iconCls =
  'p-1.5 rounded-[6px] text-steel-disabled hover:text-steel-primary hover:bg-obs-600 transition-colors disabled:opacity-40'

/** Each worklog of the day on its own line, with its start and comment. */
export function DayTable({ sheet, grid, date, isConnected }: Props) {
  const [drafts, setDrafts] = useState<string[]>([])
  const isLocked = !isConnected || sheet.bulk !== null
  let line = 0

  function lines(row: GridRow): Array<{ id: string; node: ReactNode }> {
    const cell = row.cells[date]
    const out = cell.worklogs.map((w) => ({
      id: w.id,
      node: (
        <WorklogLine
          key={w.id}
          position={line++}
          worklog={w}
          cell={cell}
          status={sheet.statuses[w.id] ?? sheet.statuses[cellKey(row, date)]}
          disabled={isLocked}
          sheet={sheet}
          onAccept={() => sheet.accept(row, date)}
        />
      ),
    }))
    if (cell.pending) {
      out.push({
        id: 'pending',
        node: (
          <SuggestionLine
            key="pending"
            position={line++}
            suggestion={cell.pending}
            cell={cell}
            status={sheet.statuses[cellKey(row, date)]}
            disabled={isLocked}
            onSend={(override) => sheet.accept(row, date, override)}
          />
        ),
      })
    }
    const isEmpty = cell.worklogs.length === 0 && !cell.pending
    if (row.issueKey && (isEmpty || drafts.includes(row.key))) {
      const issueKey = row.issueKey
      const last = cell.worklogs[cell.worklogs.length - 1]
      const start = last
        ? formatTime(
            new Date(new Date(last.startedAt).getTime() + last.seconds * 1000).toISOString(),
          )
        : '09:00'
      out.push({
        id: 'draft',
        node: (
          <DraftLine
            key="draft"
            position={line++}
            initialStart={start}
            status={sheet.statuses[`draft:${row.key}`]}
            disabled={isLocked}
            onSave={async (input) => {
              const ok = await sheet.addWorklog(
                issueKey,
                date,
                { ...input, startedAt: atTime(date, input.startedAt) },
                `draft:${row.key}`,
              )
              if (ok) setDrafts((d) => d.filter((k) => k !== row.key))
            }}
          />
        ),
      })
    }
    return out
  }

  return (
    <div className="overflow-auto rounded-[12px] border border-obs-500 bg-obs-800">
      <table className="w-full table-fixed border-separate border-spacing-0 text-xs">
        <thead className="text-[10px] uppercase tracking-widest text-steel-muted">
          <tr>
            <th className="w-80 px-4 py-2 text-left font-medium">Ticket</th>
            <th className="w-32 px-3 py-2 text-left font-medium">Start</th>
            <th className="w-24 px-3 py-2 text-center font-medium">Time</th>
            <th className="px-3 py-2 text-left font-medium">Comment</th>
            <th className="w-12" aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {grid.rows.map((row) => {
            const rowLines = lines(row)
            const canAdd = row.issueKey && row.cells[date].worklogs.length > 0
            return rowLines.map(({ id, node }, i) => (
              <tr key={`${row.key}:${id}`} className="group/line">
                {i === 0 && (
                  <th
                    rowSpan={rowLines.length}
                    className="border-t border-obs-500 px-4 py-1.5 text-left align-top font-normal"
                  >
                    <div className="flex items-center gap-2 min-h-6">
                      <div className="flex-1 min-w-0">
                        <RowHeader row={row} sheet={sheet} disabled={isLocked} />
                      </div>
                      {canAdd && !drafts.includes(row.key) && (
                        <button
                          aria-label={`Add a worklog to ${row.issueKey}`}
                          title="Add another worklog"
                          disabled={isLocked}
                          onClick={() => setDrafts((d) => [...d, row.key])}
                          className={iconCls}
                        >
                          <Plus size={12} />
                        </button>
                      )}
                    </div>
                  </th>
                )}
                {node}
              </tr>
            ))
          })}
          {isConnected && (
            <tr>
              <td className="border-t border-obs-500 px-4 py-1.5">
                <AddTicket sheet={sheet} disabled={isLocked} />
              </td>
              <td colSpan={4} className="border-t border-obs-500" />
            </tr>
          )}
        </tbody>
        <tfoot className="bg-obs-900">
          <tr>
            <th className="border-t border-obs-400 px-4 py-2 text-left text-[10px] font-medium uppercase tracking-widest text-steel-muted">
              Total
            </th>
            <td className="border-t border-obs-400" />
            <td className="border-t border-obs-400 py-2 text-center font-mono tabular-nums text-steel-primary font-medium">
              {formatHours(grid.daySeconds[date] ?? 0)}
            </td>
            <td colSpan={2} className="border-t border-obs-400 px-3 text-steel-muted">
              {grid.pendingSeconds > 0 &&
                `${formatHours(grid.pendingSeconds)} tracked is not in Jira yet`}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

const cellCls = 'border-t border-l border-obs-500 border-l-obs-500/50 p-0'

function StartInput(props: {
  value: string
  ghost?: boolean
  disabled: boolean
  onChange: (value: string) => void
  onCommit?: (value: string) => void
}) {
  return (
    <input
      type="time"
      aria-label="Start"
      value={props.value}
      disabled={props.disabled}
      onChange={(e) => props.onChange(e.target.value)}
      onBlur={(e) => props.onCommit?.(e.target.value)}
      className={`${fieldCls} scheme-dark font-mono ${props.ghost ? 'text-copper/70' : ''}`}
    />
  )
}

interface WorklogLineProps {
  position: number
  worklog: Worklog
  cell: GridCell
  status: CellStatus | undefined
  disabled: boolean
  sheet: Timesheet
  onAccept: () => void
}

function WorklogLine({
  position,
  worklog,
  cell,
  status,
  disabled,
  sheet,
  onAccept,
}: WorklogLineProps) {
  const outdated = cell.outdated?.worklog.id === worklog.id ? cell.outdated : null
  const input = { startedAt: worklog.startedAt, seconds: worklog.seconds, comment: worklog.comment }
  const isBusy = disabled || status?.state === 'saving'
  const hasError = status?.state === 'error'
  // Follow Jira, and go back to its values when a save fails
  const [start, setStart] = useSyncedState(formatTime(worklog.startedAt), hasError)
  const [comment, setComment] = useSyncedState(worklog.comment ?? '', hasError)

  function save(change: Partial<typeof input>, ack: Suggestion | null = null) {
    return sheet.updateWorklog(worklog, { ...input, ...change }, ack)
  }

  return (
    <>
      <td className={cellCls}>
        <StartInput
          value={start}
          disabled={isBusy}
          onChange={setStart}
          onCommit={(value) => {
            if (!value) setStart(formatTime(worklog.startedAt))
            else if (value !== formatTime(worklog.startedAt))
              save({ startedAt: atTime(worklog.date, value) })
          }}
        />
      </td>
      <td className={cellCls}>
        <TimeInput
          seconds={worklog.seconds}
          ghost={null}
          hasWaiting={outdated !== null}
          status={status}
          disabled={disabled}
          position={[position, 0]}
          label={`Time on ${worklog.issueKey}`}
          title={
            outdated
              ? describeCell({ ...cell, pending: null, trackedElsewhere: 0, worklogs: [] })
              : undefined
          }
          onCommit={(seconds) =>
            seconds === 0
              ? sheet.remove(worklog.issueKey, worklog.date, [worklog])
              : save({ seconds }, outdated?.suggestion ?? null)
          }
          onAccept={onAccept}
        />
      </td>
      <td className={cellCls}>
        <input
          aria-label="Comment"
          value={comment}
          placeholder="Comment"
          disabled={isBusy}
          onChange={(e) => setComment(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          onBlur={() =>
            comment !== (worklog.comment ?? '') && save({ comment: comment.trim() || null })
          }
          className={fieldCls}
        />
      </td>
      <td className={`${cellCls} text-center`}>
        <button
          aria-label="Delete worklog"
          title="Delete from Jira"
          disabled={isBusy}
          onClick={() => sheet.remove(worklog.issueKey, worklog.date, [worklog])}
          className={`${iconCls} opacity-0 group-hover/line:opacity-100 focus:opacity-100 hover:text-red-400`}
        >
          <Trash2 size={12} />
        </button>
      </td>
    </>
  )
}

interface SuggestionLineProps {
  position: number
  suggestion: Suggestion
  cell: GridCell
  status: CellStatus | undefined
  disabled: boolean
  onSend: (override: { startedAt: string; comment: string | null; seconds?: number }) => void
}

/** Tracked time not in Jira yet; its start and comment can be changed before sending. */
function SuggestionLine({
  position,
  suggestion,
  cell,
  status,
  disabled,
  onSend,
}: SuggestionLineProps) {
  const [start, setStart] = useState(formatTime(suggestion.startedAt))
  const [comment, setComment] = useState('')
  const isBusy = disabled || status?.state === 'saving'
  const send = (seconds?: number) =>
    onSend({
      startedAt: atTime(suggestion.date, start || formatTime(suggestion.startedAt)),
      comment: comment.trim() || null,
      ...(seconds !== undefined && { seconds }),
    })

  return (
    <>
      <td className={cellCls}>
        <StartInput value={start} ghost disabled={isBusy} onChange={setStart} />
      </td>
      <td className={cellCls}>
        <TimeInput
          seconds={0}
          ghost={suggestion.seconds}
          hasWaiting={false}
          status={status}
          disabled={disabled}
          position={[position, 0]}
          label={`Tracked time for ${suggestion.issueKey ?? suggestion.label}`}
          title={describeCell({ ...cell, worklogs: [] })}
          onCommit={(seconds) => seconds > 0 && send(seconds)}
          onAccept={() => send()}
        />
      </td>
      <td className={cellCls}>
        <input
          aria-label="Comment"
          value={comment}
          placeholder="Comment"
          disabled={isBusy}
          onChange={(e) => setComment(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && send()}
          className={fieldCls}
        />
      </td>
      <td className={`${cellCls} text-center`}>
        <button
          aria-label="Send to Jira"
          title={`Send ${formatHours(suggestion.seconds)} to Jira`}
          disabled={isBusy}
          onClick={() => send()}
          className={`${iconCls} text-copper-bright hover:text-copper-bright hover:bg-copper/15`}
        >
          <Check size={13} />
        </button>
      </td>
    </>
  )
}

interface DraftLineProps {
  position: number
  initialStart: string
  status: CellStatus | undefined
  disabled: boolean
  onSave: (input: { startedAt: string; seconds: number; comment: string | null }) => void
}

/** An empty worklog: saved as soon as it gets a time. */
function DraftLine({ position, initialStart, status, disabled, onSave }: DraftLineProps) {
  const [start, setStart] = useState(initialStart)
  const [comment, setComment] = useState('')
  const isBusy = disabled || status?.state === 'saving'

  return (
    <>
      <td className={cellCls}>
        <StartInput value={start} disabled={isBusy} onChange={setStart} />
      </td>
      <td className={cellCls}>
        <TimeInput
          seconds={0}
          ghost={null}
          hasWaiting={false}
          status={status}
          disabled={disabled}
          position={[position, 0]}
          label="Time"
          title="Type the time to log it, like 2, 1.5, 1:30 or 1h30"
          onCommit={(seconds) =>
            seconds > 0 &&
            onSave({ startedAt: start || initialStart, seconds, comment: comment.trim() || null })
          }
          onAccept={() => {}}
        />
      </td>
      <td className={cellCls}>
        <input
          aria-label="Comment"
          value={comment}
          placeholder="Comment"
          disabled={isBusy}
          onChange={(e) => setComment(e.target.value)}
          className={fieldCls}
        />
      </td>
      <td className={cellCls} />
    </>
  )
}
