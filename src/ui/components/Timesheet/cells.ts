import { GridCell } from '../../../domain/timesheet/Grid'
import { formatHours } from '../../../shared/duration'
import { formatTime } from '../../../shared/utils'

/** False when there is no enabled cell there. */
export function focusCell(row: number, col: number): boolean {
  const cell = document.querySelector<HTMLInputElement>(`[data-cell="${row}:${col}"]`)
  if (!cell || cell.disabled) return false
  cell.focus()
  return true
}

/** The local time typed in a time input, on the given day. */
export function atTime(date: string, time: string): string {
  return new Date(`${date}T${time}:00`).toISOString()
}

/** Everything a cell holds, for its tooltip. */
export function describeCell(cell: GridCell): string {
  const lines = cell.worklogs.map((w) =>
    [formatHours(w.seconds), `from ${formatTime(w.startedAt)}`, w.comment]
      .filter(Boolean)
      .join(' · '),
  )
  if (cell.worklogs.length > 1) lines.push('Several worklogs: change them one by one in Day view')
  if (cell.pending) {
    lines.push(`Tracked ${formatHours(cell.pending.seconds)}, not in Jira yet · Enter sends it`)
  }
  if (cell.outdated) {
    const { suggestion, worklog } = cell.outdated
    lines.push(
      `Tracked time is now ${formatHours(suggestion.seconds)}, ${formatHours(worklog.seconds)} was sent · Enter updates it`,
    )
  }
  if (cell.trackedElsewhere > 0) {
    lines.push(
      `Tracked ${formatHours(cell.trackedElsewhere)}, not offered: this day already has time logged outside TimeTray`,
    )
  }
  return lines.join('\n')
}

export function weekdayShort(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short' })
}

export function isWeekend(date: string): boolean {
  const day = new Date(`${date}T12:00:00`).getDay()
  return day === 0 || day === 6
}
