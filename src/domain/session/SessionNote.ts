import { ticketKeys } from '../timesheet/Timesheet'

const SEPARATORS = /^[\s,;:·|-]+|[\s,;:·|-]+$/g

export function projectOf(issueKey: string): string {
  return issueKey.slice(0, issueKey.lastIndexOf('-'))
}

/** A session description holds its tickets as keys, which is how the timesheet finds them. */
export function splitNote(
  description: string | null,
  projects: string[],
): { tickets: string[]; note: string } {
  const tickets = ticketKeys(description, projects)
  let note = description ?? ''
  for (const key of tickets) note = note.replace(new RegExp(`\\b${key}\\b`, 'gi'), ' ')
  return {
    tickets,
    note: note
      .replace(/\s{2,}/g, ' ')
      .replace(SEPARATORS, '')
      .trim(),
  }
}

export function joinNote(tickets: string[], note: string): string | null {
  return [...tickets, note.trim()].filter(Boolean).join(' ') || null
}
