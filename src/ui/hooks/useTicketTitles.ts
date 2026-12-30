import { useEffect, useState } from 'react'
import { useServices } from '../../app/providers/AppProvider'
import { useAssignedTickets } from './useAssignedTickets'

const titles = new Map<string, string | null>()
const asked = new Set<string>()

/** Titles of the given tickets: the user's own come with no request, others are read once. */
export function useTicketTitles(keys: string[]): Map<string, string | null> {
  const { jiraClient } = useServices()
  const assigned = useAssignedTickets()
  const [, setVersion] = useState(0)

  for (const issue of assigned?.issues ?? []) titles.set(issue.key, issue.summary)
  const missing = assigned ? keys.filter((k) => !titles.has(k) && !asked.has(k)) : []
  const missingKeys = missing.join(' ')

  useEffect(() => {
    if (!missingKeys || assigned?.isConnected === false) return
    for (const key of missingKeys.split(' ')) {
      asked.add(key)
      jiraClient
        .getIssueSummary(key)
        .catch(() => null)
        .then((title) => {
          titles.set(key, title)
          setVersion((v) => v + 1)
        })
    }
  }, [missingKeys, jiraClient, assigned?.isConnected])

  return titles
}
