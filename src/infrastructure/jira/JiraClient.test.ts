import { describe, expect, it, vi } from 'vitest'
import { JiraClient, TransportResponse } from './JiraClient'

const ok = (data: unknown): TransportResponse => ({
  status: 200,
  body: JSON.stringify(data),
  retryAfter: null,
})

function worklog(id: string, started: string, accountId = 'me') {
  return { id, started, timeSpentSeconds: 900, author: { accountId } }
}

function clientWith(worklogs: unknown[]) {
  const transport = vi.fn(async (_method: string, path: string, _body: string | null) => {
    if (path.endsWith('/myself')) return ok({ accountId: 'me' })
    if (path.endsWith('/search/jql'))
      return ok({ issues: [{ key: 'PROJ-1', fields: { summary: 'S' } }] })
    if (path.includes('/worklog')) return ok({ id: '7', worklogs, total: worklogs.length })
    throw new Error(path)
  })
  return { transport, client: new JiraClient(transport, async () => {}) }
}

describe('JiraClient', () => {
  it("keeps only the user's worklogs inside the local day", async () => {
    const at = (time: string) => new Date(time).toISOString().replace('Z', '+0000')
    const { client } = clientWith([
      worklog('mine', at('2026-12-17T09:00:00')),
      worklog('other-day', at('2026-12-18T00:00:00')),
      worklog('colleague', at('2026-12-17T09:00:00'), 'them'),
    ])
    const found = await client.getMyWorklogs('PROJ-1', '2026-12-17', '2026-12-17')
    expect(found.map((w) => w.id)).toEqual(['mine'])
  })

  it('understands the offset format Jira uses', async () => {
    const { client } = clientWith([worklog('1', '2026-12-17T06:00:00.000-0500')])
    const [entry] = await client.getReport('2026-12-01', '2026-12-31')
    expect(entry).toMatchObject({ startedAt: '2026-12-17T11:00:00.000Z', summary: 'S' })
  })

  it('sends the start time in the format Jira accepts', async () => {
    const { client, transport } = clientWith([])
    await client.addWorklog('PROJ-1', {
      startedAt: '2026-12-17T11:00:00.000Z',
      seconds: 900,
      comment: null,
    })
    expect(JSON.parse(transport.mock.calls[0][2]!)).toEqual({
      started: '2026-12-17T11:00:00.000+0000',
      timeSpentSeconds: 900,
    })
  })

  it('waits and retries when rate limited, but never repeats a failed write', async () => {
    const wait = vi.fn(async () => {})
    const limited = vi
      .fn()
      .mockResolvedValueOnce({ status: 429, body: '', retryAfter: 3 })
      .mockResolvedValue(ok({ id: '7' }))
    const input = { startedAt: '2026-12-17T11:00:00.000Z', seconds: 900, comment: null }
    expect(await new JiraClient(limited, wait).addWorklog('PROJ-1', input)).toBe('7')
    expect(wait).toHaveBeenCalledWith(3000)

    const failing = vi.fn(async () => ({ status: 500, body: 'x', retryAfter: null }))
    await expect(new JiraClient(failing, wait).addWorklog('PROJ-1', input)).rejects.toThrow('500')
    expect(failing).toHaveBeenCalledTimes(1)
  })

  it('deletes a worklog, which Jira answers with no body', async () => {
    const transport = vi.fn(async () => ({ status: 204, body: '', retryAfter: null }))
    await new JiraClient(transport, async () => {}).deleteWorklog('PROJ-1', '7')
    expect(transport).toHaveBeenCalledWith('DELETE', '/rest/api/3/issue/PROJ-1/worklog/7', null)
  })

  it('answers null for a ticket that does not exist', async () => {
    const missing = vi.fn(async () => ({ status: 404, body: '', retryAfter: null }))
    expect(await new JiraClient(missing, async () => {}).getIssueSummary('PROJ-9')).toBeNull()
  })

  it("reads the user's open tickets, page after page", async () => {
    const transport = vi
      .fn()
      .mockResolvedValueOnce(
        ok({
          issues: [{ key: 'PROJ-1', fields: { summary: 'A', status: { name: 'To Do' } } }],
          nextPageToken: 'next',
        }),
      )
      .mockResolvedValueOnce(ok({ issues: [{ key: 'PROJ-2', fields: { summary: 'B' } }] }))
    const found = await new JiraClient(transport, async () => {}).getAssignedIssues()
    expect(found).toEqual([
      { key: 'PROJ-1', summary: 'A', status: 'To Do' },
      { key: 'PROJ-2', summary: 'B', status: '' },
    ])
    expect(JSON.parse(transport.mock.calls[1][2]).nextPageToken).toBe('next')
  })

  it('reads worklogs from the search when it carries them all', async () => {
    const at = (time: string) => new Date(time).toISOString().replace('Z', '+0000')
    const transport = vi.fn(async (_method: string, path: string, _body: string | null) => {
      if (path.endsWith('/myself')) return ok({ accountId: 'me' })
      if (path.endsWith('/search/jql')) {
        return ok({
          issues: [
            {
              key: 'PROJ-1',
              fields: {
                summary: 'S',
                worklog: {
                  total: 2,
                  worklogs: [
                    worklog('a', at('2026-12-17T09:00:00')),
                    worklog('b', at('2026-12-17T10:00:00'), 'them'),
                  ],
                },
              },
            },
            {
              key: 'PROJ-2',
              fields: { summary: 'T', worklog: { total: 21, worklogs: [] } },
            },
          ],
        })
      }
      if (path.includes('PROJ-2/worklog')) {
        return ok({ worklogs: [worklog('c', at('2026-12-17T11:00:00'))], total: 1 })
      }
      throw new Error(path)
    })
    const client = new JiraClient(transport, async () => {})
    const report = await client.getReport('2026-12-17', '2026-12-17')
    expect(report.map((w) => w.id)).toEqual(['a', 'c'])
    expect(transport.mock.calls.filter(([, path]) => path.includes('/worklog'))).toHaveLength(1)
    expect(client.cachedReport('2026-12-17', '2026-12-17')).toEqual(report)
    expect(client.cachedReport('2026-12-18', '2026-12-18')).toBeNull()
  })
})
