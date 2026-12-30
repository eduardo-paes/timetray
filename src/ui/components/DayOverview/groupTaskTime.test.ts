import { describe, expect, it } from 'vitest'
import { WorkSession } from '../../../domain/session/WorkSession'
import { groupTaskTime } from './groupTaskTime'

let n = 0
function session(minutes: number, description: string | null, running = false): WorkSession {
  const start = new Date('2026-12-30T09:00:00Z')
  const end = new Date(start.getTime() + minutes * 60_000)
  return {
    id: String(n++),
    taskId: 't',
    startedAt: start.toISOString(),
    endedAt: running ? null : end.toISOString(),
    source: 'tray',
    createdAt: start.toISOString(),
    description,
  }
}

describe('groupTaskTime', () => {
  it('groups by ticket, keeping the notes written beside it', () => {
    const groups = groupTaskTime(
      [session(30, 'TT-1 pairing'), session(10, 'tt-1'), session(20, 'TT-2')],
      ['TT'],
    )
    expect(groups.map((g) => [g.id, g.seconds, g.sessions, g.notes])).toEqual([
      ['TT-1', 2400, 2, ['pairing']],
      ['TT-2', 1200, 1, []],
    ])
  })

  it('splits a session on several tickets evenly', () => {
    const groups = groupTaskTime([session(30, 'TT-1 TT-2')], ['TT'])
    expect(groups.map((g) => g.seconds)).toEqual([900, 900])
  })

  it('groups notes without case, and sessions without a note together', () => {
    const groups = groupTaskTime(
      [session(10, 'Standup'), session(5, 'standup'), session(20, null), session(1, '')],
      ['TT'],
    )
    expect(groups.map((g) => [g.id, g.ticket, g.notes, g.sessions])).toEqual([
      ['', null, [], 2],
      ['standup', null, ['Standup'], 2],
    ])
  })

  it('counts the running session and marks its group', () => {
    const [group] = groupTaskTime([session(0, 'TT-3', true)], ['TT'])
    expect(group.isRunning).toBe(true)
  })
})
