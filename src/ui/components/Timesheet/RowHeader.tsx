import { CircleDashed } from 'lucide-react'
import { GridRow } from '../../../domain/timesheet/Grid'
import { normalizeIssueKey } from '../../../domain/timesheet/Timesheet'
import { Timesheet } from './useTimesheet'

interface Props {
  row: GridRow
  sheet: Timesheet
  disabled: boolean
}

export function RowHeader({ row, sheet, disabled }: Props) {
  if (row.issueKey) {
    return (
      <div className="flex items-baseline gap-2 min-w-0" title={row.summary || row.issueKey}>
        <span className="font-mono text-[11px] text-steel-muted shrink-0">{row.issueKey}</span>
        <span className="truncate text-steel-secondary">
          {row.summary || <span className="text-steel-disabled">No title</span>}
        </span>
      </div>
    )
  }

  const label = row.label ?? ''
  const text = sheet.targets[label] ?? ''
  const isInvalid = text !== '' && !normalizeIssueKey(text)
  return (
    <div className="flex items-center gap-2 min-w-0">
      <CircleDashed size={12} className="shrink-0 text-copper" aria-hidden />
      <span className="truncate text-steel-secondary" title={`${label}: needs a ticket`}>
        {label}
      </span>
      <input
        aria-label={`Ticket for ${label}`}
        value={text}
        placeholder="Ticket"
        disabled={disabled}
        onChange={(e) => sheet.setTarget(label, e.target.value)}
        onBlur={() => sheet.setTarget(label, normalizeIssueKey(text) ?? text)}
        className={`ml-auto w-24 shrink-0 rounded-[6px] border bg-obs-900 px-2 py-1 font-mono text-[11px] text-steel-primary placeholder:text-steel-disabled focus:outline-hidden focus:border-copper/60 ${
          isInvalid ? 'border-red-500/60' : 'border-copper/40'
        }`}
      />
    </div>
  )
}
