import { WorkSession, elapsedSeconds } from '../../../domain/session/WorkSession'
import { splitNote } from '../../../domain/session/SessionNote'

export interface TimeGroup {
  /** A ticket key, the note in lower case, or '' for sessions without either. */
  id: string
  ticket: string | null
  /** The note as first written; notes beside a ticket are listed with it. */
  notes: string[]
  seconds: number
  sessions: number
  isRunning: boolean
}

/** A task's day, by ticket when it has them and by note otherwise, longest first. */
export function groupTaskTime(sessions: WorkSession[], projects: string[]): TimeGroup[] {
  const groups = new Map<string, TimeGroup>()

  function add(id: string, ticket: string | null, note: string, seconds: number, s: WorkSession) {
    const group = groups.get(id) ?? {
      id,
      ticket,
      notes: [],
      seconds: 0,
      sessions: 0,
      isRunning: false,
    }
    group.seconds += seconds
    group.sessions += 1
    group.isRunning ||= !s.endedAt
    if (note && !group.notes.some((n) => n.toLowerCase() === note.toLowerCase())) {
      group.notes.push(note)
    }
    groups.set(id, group)
  }

  for (const s of sessions) {
    const seconds = elapsedSeconds(s)
    const { tickets, note } = splitNote(s.description, projects)
    // As in the timesheet, a session on several tickets splits its time evenly
    for (const key of tickets) add(key, key, note, seconds / tickets.length, s)
    if (tickets.length === 0) add(note.toLowerCase(), null, note, seconds, s)
  }

  return [...groups.values()].sort((a, b) => b.seconds - a.seconds)
}
