import { useEffect, useState } from 'react'
import { useServices } from '../../../app/providers/AppProvider'
import { useAppStore } from '../../../app/store/appStore'
import { buttonCls, cardCls } from '../Settings/fieldStyles'

export function UpdateSettings({ onShowUpdate }: { onShowUpdate: () => void }) {
  const { updateService } = useServices()
  const availableUpdate = useAppStore((s) => s.availableUpdate)
  const setAvailableUpdate = useAppStore((s) => s.setAvailableUpdate)
  const [version, setVersion] = useState('')
  const [isChecking, setIsChecking] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    updateService
      .getCurrentVersion()
      .then(setVersion)
      .catch(() => {})
  }, [updateService])

  async function handleCheck() {
    setIsChecking(true)
    setMessage(null)
    try {
      const update = await updateService.check()
      setAvailableUpdate(update)
      if (update) onShowUpdate()
      else setMessage('You have the latest version.')
    } catch (e) {
      console.warn('[TimeTray] Update check failed:', e)
      setMessage('Could not check for updates. Check your connection and try again.')
    } finally {
      setIsChecking(false)
    }
  }

  return (
    <section>
      <p className="text-[10px] text-steel-disabled uppercase tracking-widest mb-3 font-medium">
        Updates
      </p>
      <div className={`${cardCls} flex items-center justify-between gap-4`}>
        <div>
          <div className="text-sm text-steel-secondary">TimeTray {version}</div>
          <div className="text-[10px] text-steel-muted mt-0.5" role="status">
            {message ??
              (availableUpdate
                ? `Version ${availableUpdate.version} is available.`
                : 'Checks for a new version once a day.')}
          </div>
        </div>
        <button
          onClick={availableUpdate ? onShowUpdate : handleCheck}
          disabled={isChecking}
          className={`${buttonCls} !mt-0 flex-shrink-0`}
        >
          {isChecking ? 'Checking…' : availableUpdate ? 'See update' : 'Check for updates'}
        </button>
      </div>
    </section>
  )
}
