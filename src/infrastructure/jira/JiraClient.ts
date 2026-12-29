import { invoke } from '@tauri-apps/api/core'
import { daysFrom, isoToLocalDate, localDayBounds } from '../../shared/utils'

const PAGE_SIZE = 100
const MAX_ATTEMPTS = 4
const CONCURRENCY = 6
const MAX_ASSIGNED = 300

export interface JiraAccount {
  site: string
  email: string
}

export interface JiraWorklog {
  id: string
  issueKey: string
  startedAt: string
  seconds: number
  comment: string | null
}

export interface ReportedWorklog extends JiraWorklog {
  date: string
  summary: string
}

export interface JiraIssue {
  key: string
  summary: string
  status: string
}

export interface WorklogInput {
  startedAt: string
  seconds: number
  comment: string | null
}

export interface TransportResponse {
  status: number
  body: string
  retryAfter: number | null
}

export type Transport = (
  method: string,
  path: string,
  body: string | null,
) => Promise<TransportResponse>

export const tauriTransport: Transport = (method, path, body) =>
  invoke('jira_request', { method, path, body })

export class JiraError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

interface AdfNode {
  type?: string
  text?: string
  content?: AdfNode[]
}

interface RawWorklog {
  id: string
  author?: { accountId?: string }
  started: string
  timeSpentSeconds: number
  comment?: AdfNode
}

function adfToText(node: AdfNode | undefined): string {
  if (!node) return ''
  if (node.type === 'hardBreak') return '\n'
  const inner = (node.content ?? []).map(adfToText).join(node.type === 'doc' ? '\n' : '')
  return (node.text ?? '') + inner
}

function textToAdf(text: string) {
  return {
    type: 'doc',
    version: 1,
    content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] }],
  }
}

function errorMessage(status: number, body: string): string {
  if (status === 401) return 'Jira rejected the API token. Reconnect in Settings.'
  if (status === 404) return 'Ticket not found, or you have no access to it'
  try {
    const parsed = JSON.parse(body) as {
      errorMessages?: string[]
      errors?: Record<string, string>
    }
    const messages = [...(parsed.errorMessages ?? []), ...Object.values(parsed.errors ?? {})]
    if (messages.length > 0) return messages.join(' ')
  } catch {
    // Not JSON: use the generic message
  }
  return `Jira answered with status ${status}`
}

export async function mapConcurrently<T, R>(items: T[], fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const i = next++
      results[i] = await fn(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker))
  return results
}

export class JiraClient {
  private accountId: string | null = null

  constructor(
    private transport: Transport,
    private wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
  ) {}

  getAccount(): Promise<JiraAccount | null> {
    return invoke('jira_account')
  }

  async connect(site: string, email: string, token: string): Promise<JiraAccount> {
    this.accountId = null
    return invoke('jira_connect', { site, email, token })
  }

  async disconnect(): Promise<void> {
    this.accountId = null
    await invoke('jira_disconnect')
  }

  /** The user's own worklogs on a ticket, between two local dates (inclusive). */
  async getMyWorklogs(issueKey: string, from: string, to: string): Promise<JiraWorklog[]> {
    const accountId = await this.getAccountId()
    const startMs = Date.parse(localDayBounds(from).start)
    const endMs = Date.parse(localDayBounds(to).end)
    const found: JiraWorklog[] = []

    for (let startAt = 0; ;) {
      const query = new URLSearchParams({
        startedAfter: String(startMs - 1),
        startedBefore: String(endMs + 1),
        startAt: String(startAt),
        maxResults: String(PAGE_SIZE),
      })
      const page = await this.request<{ worklogs: RawWorklog[]; total: number }>(
        'GET',
        `/rest/api/3/issue/${encodeURIComponent(issueKey)}/worklog?${query}`,
      )
      for (const w of page.worklogs) {
        const started = Date.parse(toStandardIso(w.started))
        if (w.author?.accountId !== accountId || started < startMs || started > endMs) continue
        found.push({
          id: w.id,
          issueKey,
          startedAt: new Date(started).toISOString(),
          seconds: w.timeSpentSeconds,
          comment: adfToText(w.comment).trim() || null,
        })
      }
      startAt += page.worklogs.length
      if (page.worklogs.length === 0 || startAt >= page.total) return found
    }
  }

  async addWorklog(issueKey: string, input: WorklogInput): Promise<string> {
    const created = await this.request<{ id: string }>(
      'POST',
      `/rest/api/3/issue/${encodeURIComponent(issueKey)}/worklog`,
      { ...this.toPayload(input), ...(input.comment && { comment: textToAdf(input.comment) }) },
    )
    return created.id
  }

  async updateWorklog(issueKey: string, id: string, input: WorklogInput): Promise<void> {
    await this.request(
      'PUT',
      `/rest/api/3/issue/${encodeURIComponent(issueKey)}/worklog/${encodeURIComponent(id)}`,
      { ...this.toPayload(input), comment: textToAdf(input.comment ?? '') },
    )
  }

  async deleteWorklog(issueKey: string, id: string): Promise<void> {
    await this.request(
      'DELETE',
      `/rest/api/3/issue/${encodeURIComponent(issueKey)}/worklog/${encodeURIComponent(id)}`,
    )
  }

  /** Null when the ticket does not exist or the user cannot see it. */
  async getIssueSummary(issueKey: string): Promise<string | null> {
    try {
      const issue = await this.request<{ fields: { summary: string } }>(
        'GET',
        `/rest/api/3/issue/${encodeURIComponent(issueKey)}?fields=summary`,
      )
      return issue.fields.summary
    } catch (e) {
      if (e instanceof JiraError && e.status === 404) return null
      throw e
    }
  }

  /** Open tickets assigned to the user, most recently updated first. */
  async getAssignedIssues(): Promise<JiraIssue[]> {
    const jql = 'assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC'
    const found: JiraIssue[] = []
    let nextPageToken: string | undefined
    do {
      const page = await this.request<{
        issues: Array<{ key: string; fields: { summary: string; status?: { name: string } } }>
        nextPageToken?: string
      }>('POST', '/rest/api/3/search/jql', {
        jql,
        fields: ['summary', 'status'],
        maxResults: PAGE_SIZE,
        nextPageToken,
      })
      for (const { key, fields } of page.issues) {
        found.push({ key, summary: fields.summary, status: fields.status?.name ?? '' })
      }
      nextPageToken = page.nextPageToken
    } while (nextPageToken && found.length < MAX_ASSIGNED)
    return found
  }

  /** Everything the user logged between two local dates, oldest first. */
  async getReport(from: string, to: string): Promise<ReportedWorklog[]> {
    // Jira evaluates worklogDate in the profile's time zone, so search one day wider and let
    // getMyWorklogs apply the exact local bounds.
    const jql = `worklogAuthor = currentUser() AND worklogDate >= "${daysFrom(from, -1)}" AND worklogDate <= "${daysFrom(to, 1)}"`
    const issues: Array<{ key: string; fields: { summary: string } }> = []
    let nextPageToken: string | undefined
    do {
      const page = await this.request<{ issues: typeof issues; nextPageToken?: string }>(
        'POST',
        '/rest/api/3/search/jql',
        { jql, fields: ['summary'], maxResults: PAGE_SIZE, nextPageToken },
      )
      issues.push(...page.issues)
      nextPageToken = page.nextPageToken
    } while (nextPageToken)

    const perIssue = await mapConcurrently(issues, async ({ key, fields }) =>
      (await this.getMyWorklogs(key, from, to)).map((w) => ({
        ...w,
        date: isoToLocalDate(w.startedAt),
        summary: fields.summary,
      })),
    )
    return perIssue
      .flat()
      .sort(
        (a, b) => a.startedAt.localeCompare(b.startedAt) || a.issueKey.localeCompare(b.issueKey),
      )
  }

  private toPayload({ startedAt, seconds }: WorklogInput) {
    // Jira rejects the "Z" suffix
    return { started: startedAt.replace('Z', '+0000'), timeSpentSeconds: seconds }
  }

  private async getAccountId(): Promise<string> {
    if (!this.accountId) {
      const me = await this.request<{ accountId: string }>('GET', '/rest/api/3/myself')
      this.accountId = me.accountId
    }
    return this.accountId
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      const response = await this.transport(method, path, body ? JSON.stringify(body) : null)
      if (response.status === 429 && attempt < MAX_ATTEMPTS) {
        await this.wait((response.retryAfter ?? 2 ** attempt) * 1000)
        continue
      }
      if (response.status < 200 || response.status >= 300) {
        throw new JiraError(errorMessage(response.status, response.body), response.status)
      }
      // A deleted worklog answers 204 with no body
      return (response.body ? JSON.parse(response.body) : undefined) as T
    }
  }
}

/** Jira sends "-0500"; only "-05:00" is standard ISO 8601. */
function toStandardIso(jiraDate: string): string {
  return jiraDate.replace(/([+-]\d{2})(\d{2})$/, '$1:$2')
}
