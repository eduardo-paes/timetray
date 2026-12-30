import { useEffect, useState } from 'react'
import { useServices } from '../../app/providers/AppProvider'
import { JiraClient, JiraIssue } from '../../infrastructure/jira/JiraClient'

const FRESH_MS = 5 * 60_000

export interface AssignedTickets {
  issues: JiraIssue[]
  isConnected: boolean
  error: string | null
  loadedAt: number
}

let cache: AssignedTickets | null = null
let pending: Promise<AssignedTickets> | null = null

/** Read once and shared, so opening a session never waits for Jira when Home already asked. */
export function loadAssignedTickets(
  jira: Pick<JiraClient, 'getAccount' | 'getAssignedIssues' | 'cachedAssignedIssues'>,
): Promise<AssignedTickets> {
  if (cache && Date.now() - cache.loadedAt < FRESH_MS) return Promise.resolve(cache)
  pending ??= (async () => {
    try {
      const isConnected = (await jira.getAccount()) !== null
      const issues = isConnected ? await jira.getAssignedIssues() : []
      cache = { issues, isConnected, error: null, loadedAt: Date.now() }
    } catch (e) {
      // Keep what was read before, and try again next time
      const error = e instanceof Error ? e.message : String(e)
      const issues = cache?.issues ?? jira.cachedAssignedIssues() ?? []
      cache = { issues, isConnected: true, error, loadedAt: 0 }
    }
    pending = null
    return cache
  })()
  return pending
}

/** What the last run read, shown until the fresh list arrives. */
function lastRead(jira: Pick<JiraClient, 'cachedAssignedIssues'>): AssignedTickets | null {
  const issues = jira.cachedAssignedIssues()
  return issues && { issues, isConnected: true, error: null, loadedAt: 0 }
}

export function useAssignedTickets(): AssignedTickets | null {
  const { jiraClient } = useServices()
  const [tickets, setTickets] = useState(() => cache ?? lastRead(jiraClient))
  useEffect(() => {
    let isStale = false
    loadAssignedTickets(jiraClient).then((loaded) => !isStale && setTickets(loaded))
    return () => {
      isStale = true
    }
  }, [jiraClient])
  return tickets
}
