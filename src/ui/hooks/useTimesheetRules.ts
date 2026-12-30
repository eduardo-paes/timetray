import { useEffect, useState } from 'react'
import { useServices } from '../../app/providers/AppProvider'
import { Task } from '../../domain/task/Task'
import { TimesheetRules } from '../../domain/timesheet/Timesheet'

const listeners = new Set<() => void>()

/** Call after saving rules, so every view showing them reads them again. */
export function notifyRulesChanged() {
  for (const listener of listeners) listener()
}

export function useTimesheetRules(tasks: Task[]): TimesheetRules | null {
  const { timesheetService } = useServices()
  const [rules, setRules] = useState<TimesheetRules | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    const listener = () => setVersion((v) => v + 1)
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }, [])

  useEffect(() => {
    let isStale = false
    timesheetService
      .getRules(tasks)
      .then((loaded) => !isStale && setRules(loaded))
      .catch(() => {})
    return () => {
      isStale = true
    }
  }, [timesheetService, tasks, version])

  return rules
}
