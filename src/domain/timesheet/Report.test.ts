import { describe, expect, it } from 'vitest'
import { groupByDay, groupByTicket, toCsv } from './Report'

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

  it('exports one line per worklog', () => {
    expect(toCsv(entries).split('\n').slice(0, 3)).toEqual([
      'date,ticket,summary,hours,comment',
      '2026-12-16,PROJ-1,"Summary, PROJ-1",1,',
      '2026-12-17,PROJ-1,"Summary, PROJ-1",0.25,OPS-7',
    ])
  })
})
