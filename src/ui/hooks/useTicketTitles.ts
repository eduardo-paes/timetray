import { useEffect, useState } from 'react'
import { useServices } from '../../app/providers/AppProvider'
import { useAssignedTickets } from './useAssignedTickets'

const titles = new Map<string, string | null>()
const asked = new Set<string>()

/**
 * Titles of the given tickets: the user's own come with no request, others are read once per
 * run, showing the title saved by the last run meanwhile.
 */
export function useTicketTitles(keys: string[]): Map<string, string | null> {
  const { jiraClient } = useServices()
  const assigned = useAssignedTickets()
  const [, setVersion] = useState(0)

  const own = new Set<string>()
  for (const issue of assigned?.issues ?? []) {
    titles.set(issue.key, issue.summary)
    own.add(issue.key)
  }
  for (const key of keys) {
    const saved = titles.has(key) ? undefined : jiraClient.cachedTitle(key)
    if (saved !== undefined) titles.set(key, saved)
  }
  const missing = assigned ? keys.filter((k) => !own.has(k) && !asked.has(k)) : []
  const missingKeys = missing.join(' ')

  useEffect(() => {
    if (!missingKeys || assigned?.isConnected === false) return
    for (const key of missingKeys.split(' ')) {
      asked.add(key)
      jiraClient.getIssueSummary(key).then(
        (title) => {
          titles.set(key, title)
          setVersion((v) => v + 1)
        },
        () => {
          // Offline: keep the saved title, if any
          if (titles.has(key)) return
          titles.set(key, null)
          setVersion((v) => v + 1)
        },
      )
    }
  }, [missingKeys, jiraClient, assigned?.isConnected])

  return titles
}
