import { describe, expect, it } from 'vitest'
import { groupByDay, groupByTicket, toTimesheetCsv } from './Report'

const entry = (date: string, issueKey: string, seconds: number, comment: string | null = null) => ({
  date,
  issueKey,
  seconds,
  comment,
  summary: `Summary, ${issueKey}`,
})
const entries = [
  entry('2026-12-16', 'PROJ-1', 3600),
  entry('2026-12-17', 'PROJ-1', 900, 'OPS-7'),
  entry('2026-12-17', 'PROJ-2', 7200),
]

describe('Report', () => {
  it('totals per day in order', () => {
    expect(groupByDay(entries).map((d) => [d.date, d.seconds, d.entries.length])).toEqual([
      ['2026-12-16', 3600, 1],
      ['2026-12-17', 8100, 2],
    ])
  })

  it('totals per ticket, largest first', () => {
    expect(groupByTicket(entries).map((t) => [t.issueKey, t.seconds])).toEqual([
      ['PROJ-2', 7200],
      ['PROJ-1', 4500],
    ])
  })

  it('exports one line per day and ticket, sorted by ticket', () => {
    const csv = toTimesheetCsv(
      [
        entry('2026-12-17', 'PROJ-9', 7200),
        entry('2026-12-17', 'PROJ-10', 900),
        entry('2026-12-17', 'PROJ-9', 1800),
        { ...entry('2026-12-16', 'PROJ-2', 3600), summary: 'Say "hi"' },
      ],
      { person: 'Jane Doe [1]', project: 'Acme [2]' },
    )
    expect(csv).toBe(
      [
        'Date,Person,Project,Hours,Notes',
        '2026-12-16,Jane Doe [1],Acme [2],1,"PROJ-2 Say ""hi"""',
        '2026-12-17,Jane Doe [1],Acme [2],0.25,"PROJ-10 Summary, PROJ-10"',
        '2026-12-17,Jane Doe [1],Acme [2],2.5,"PROJ-9 Summary, PROJ-9"',
        '',
      ].join('\r\n'),
    )
  })
})
