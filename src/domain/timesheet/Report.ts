import { escapeCsv } from '../../shared/csv'

export interface ReportEntry {
  date: string
  issueKey: string
  summary: string
  seconds: number
  comment: string | null
}

export interface DayTotal<T extends ReportEntry> {
  date: string
  seconds: number
  entries: T[]
}

export interface TicketTotal {
  issueKey: string
  summary: string
  seconds: number
}

export function groupByDay<T extends ReportEntry>(entries: T[]): DayTotal<T>[] {
  const days = new Map<string, DayTotal<T>>()
  for (const e of entries) {
    const day = days.get(e.date) ?? { date: e.date, seconds: 0, entries: [] }
    day.seconds += e.seconds
    day.entries.push(e)
    days.set(e.date, day)
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date))
}

export function groupByTicket(entries: ReportEntry[]): TicketTotal[] {
  const tickets = new Map<string, TicketTotal>()
  for (const { issueKey, summary, seconds } of entries) {
    const ticket = tickets.get(issueKey) ?? { issueKey, summary, seconds: 0 }
    ticket.seconds += seconds
    tickets.set(issueKey, ticket)
  }
  return [...tickets.values()].sort((a, b) => b.seconds - a.seconds)
}

export function toCsv(entries: ReportEntry[]): string {
  const rows = entries.map((e) =>
    [
      e.date,
      e.issueKey,
      escapeCsv(e.summary),
      String(Math.round((e.seconds / 3600) * 100) / 100),
      escapeCsv(e.comment),
    ].join(','),
  )
  return ['date,ticket,summary,hours,comment', ...rows].join('\n')
}
