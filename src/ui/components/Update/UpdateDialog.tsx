import { useState } from 'react'
import { useServices } from '../../../app/providers/AppProvider'
import { useAppStore } from '../../../app/store/appStore'
import { InstallProgress } from '../../../application/services/UpdateService'
import { isLinux } from '../../../shared/platform'
import { AvailableUpdate } from '../../../infrastructure/updater/AppUpdater'

interface Props {
  update: AvailableUpdate
  onClose: () => void
}

export function UpdateDialog({ update, onClose }: Props) {
  const { updateService } = useServices()
  const isTracking = useAppStore((s) => s.activeSession !== null)
  const [progress, setProgress] = useState<InstallProgress | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleInstall() {
    setError(null)
    try {
      await updateService.install(update, setProgress)
    } catch (e) {
      setError(String(e))
      setProgress(null)
    }
  }

  const ratio = progress?.step === 'downloading' ? progress.ratio : 1

  return (
    <div className="fixed inset-0 bg-obs-950/80 flex items-center justify-center z-50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-title"
        className="bg-obs-800 border border-obs-500 rounded-[12px] w-104 p-5 space-y-4"
      >
        <h3 id="update-title" className="text-sm font-semibold text-steel-primary">
          TimeTray {update.version} is available
        </h3>

        {update.notes && (
          <div className="max-h-48 overflow-y-auto text-xs leading-relaxed text-steel-secondary whitespace-pre-line">
            {update.notes}
          </div>
        )}

        {progress ? (
          <div>
            <div className="h-1.5 rounded-full bg-obs-600 overflow-hidden">
              <div
                className={`h-full rounded-full bg-copper-bright transition-[width] ${
                  progress.step === 'installing' ? 'animate-pulse' : ''
                }`}
                style={{ width: `${ratio * 100}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-steel-muted">
              {progress.step === 'downloading'
                ? `Downloading… ${Math.round(ratio * 100)}%`
                : 'Installing…'}
            </p>
          </div>
        ) : (
          <p className="text-xs text-steel-muted">
            TimeTray will restart.{isTracking && ' Your timer keeps running.'}
            {isLinux && ' Your system may ask for your password.'}
          </p>
        )}

        {error && (
          <p className="text-xs text-red-400 wrap-break-word">
            The update was not installed. {error}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            disabled={progress !== null}
            className="px-3 py-1.5 text-xs text-steel-muted hover:text-steel-primary transition-colors disabled:opacity-40"
          >
            Later
          </button>
          <button
            onClick={handleInstall}
            disabled={progress !== null}
            className="px-3 py-1.5 text-xs bg-copper hover:bg-copper-bright text-obs-950 font-medium rounded-[6px] transition-colors disabled:opacity-40"
          >
            {error ? 'Try again' : 'Update and restart'}
          </button>
        </div>
      </div>
    </div>
  )
}
