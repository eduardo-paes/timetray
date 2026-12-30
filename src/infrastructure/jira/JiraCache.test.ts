import { describe, expect, it, vi } from 'vitest'
import { CacheStorage, JiraCache } from './JiraCache'

function memoryStorage(): CacheStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

const entry = (issueKey: string, summary: string) => ({
  id: '1',
  issueKey,
  startedAt: '2026-12-17T12:00:00.000Z',
  seconds: 900,
  comment: null,
  date: '2026-12-17',
  summary,
})

describe('JiraCache', () => {
  it('keeps reports, tickets and titles across restarts', () => {
    const storage = memoryStorage()
    const cache = new JiraCache(storage)
    cache.setReport('2026-12-01', '2026-12-31', [entry('PROJ-1', 'Report title')])
    cache.setAssigned([{ key: 'PROJ-2', summary: 'Assigned', status: 'To Do' }])
    cache.flush()

    const next = new JiraCache(storage)
    expect(next.report('2026-12-01', '2026-12-31')).toHaveLength(1)
    expect(next.assignedIssues()?.[0].key).toBe('PROJ-2')
    expect(next.title('PROJ-1')).toBe('Report title')
    expect(next.title('PROJ-2')).toBe('Assigned')
  })

  it('drops the oldest report past the limit', () => {
    const cache = new JiraCache(null)
    for (let day = 1; day <= 25; day++) {
      const date = `2026-12-${String(day).padStart(2, '0')}`
      cache.setReport(date, date, [])
    }
    expect(cache.report('2026-12-01', '2026-12-01')).toBeNull()
    expect(cache.report('2026-12-25', '2026-12-25')).toEqual([])
  })

  it('forgets everything when cleared, so another account never sees it', () => {
    vi.useFakeTimers()
    const storage = memoryStorage()
    const cache = new JiraCache(storage)
    cache.setTitle('PROJ-1', 'T')
    vi.runAllTimers()
    expect(storage.data.size).toBe(1)
    cache.clear()
    vi.runAllTimers()
    expect(storage.data.size).toBe(0)
    expect(new JiraCache(storage).title('PROJ-1')).toBeUndefined()
    vi.useRealTimers()
  })

  it('survives a broken stored value', () => {
    const storage = memoryStorage()
    storage.setItem('timetray.jiraCache', '{not json')
    expect(new JiraCache(storage).report('a', 'b')).toBeNull()
  })
})
