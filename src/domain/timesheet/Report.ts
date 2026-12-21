import { escapeCsv } from '../../shared/csv'

export interface ReportEntry {
  date: string
  issueKey: string
  summary: string
  seconds: number
  comment: string | null
}

/** Written on every line of the exported timesheet. */
export interface ReportIdentity {
  person: string
  project: string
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

/** One line per day and ticket, in the layout the time tracking system imports. */
export function toTimesheetCsv(
  entries: ReportEntry[],
  { person, project }: ReportIdentity,
): string {
  const rows = groupByDay(entries).flatMap(({ date, entries: dayEntries }) =>
    groupByTicket(dayEntries)
      .sort((a, b) => (a.issueKey < b.issueKey ? -1 : 1))
      .map((t) => [
        date,
        person,
        project,
        String(Math.round((t.seconds / 3600) * 100) / 100),
        `${t.issueKey} ${t.summary}`,
      ]),
  )
  return [['Date', 'Person', 'Project', 'Hours', 'Notes'], ...rows]
    .map((row) => `${row.map(escapeCsv).join(',')}\r\n`)
    .join('')
}
