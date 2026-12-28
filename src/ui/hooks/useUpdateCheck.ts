import { useEffect } from 'react'
import { useServices } from '../../app/providers/AppProvider'
import { useAppStore } from '../../app/store/appStore'

const HOUR_MS = 60 * 60 * 1000

/** Looks for a new version on start and then once a day. */
export function useUpdateCheck() {
  const { updateService } = useServices()
  const setAvailableUpdate = useAppStore((s) => s.setAvailableUpdate)

  useEffect(() => {
    if (import.meta.env.DEV) return
    function checkIfDue() {
      if (!updateService.isCheckDue()) return
      updateService
        .check()
        .then(setAvailableUpdate)
        .catch((e) => console.warn('[TimeTray] Update check failed:', e))
    }
    checkIfDue()
    // Hourly, because a daily timer drifts while the computer sleeps
    const interval = setInterval(checkIfDue, HOUR_MS)
    return () => clearInterval(interval)
  }, [updateService, setAvailableUpdate])
}
