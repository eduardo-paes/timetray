import { BundleType, getBundleType, getVersion } from '@tauri-apps/api/app'
import { Channel, invoke } from '@tauri-apps/api/core'
import { relaunch } from '@tauri-apps/plugin-process'
import { check } from '@tauri-apps/plugin-updater'

const CHECK_TIMEOUT_MS = 15_000

export interface AvailableUpdate {
  version: string
  notes: string
  /** Reports the downloaded share, from 0 to 1. */
  download: (onProgress: (ratio: number) => void) => Promise<void>
  /** On Windows the app exits here and the installer starts it again. */
  install: () => Promise<void>
}

// The plugin cannot install our RPM; see src-tauri/src/rpm_update.rs
function downloadRpm(onProgress: (ratio: number) => void): Promise<void> {
  return invoke('rpm_update_download', { onProgress: new Channel<number>(onProgress) })
}

function installRpm(): Promise<void> {
  return invoke('rpm_update_install')
}

export class AppUpdater {
  getCurrentVersion(): Promise<string> {
    return getVersion()
  }

  async check(): Promise<AvailableUpdate | null> {
    const update = await check({ timeout: CHECK_TIMEOUT_MS })
    if (!update) return null
    const { version, body: notes = '' } = update
    if ((await getBundleType()) === BundleType.Rpm) {
      return { version, notes, download: downloadRpm, install: installRpm }
    }
    return {
      version,
      notes,
      download: (onProgress) => {
        let total = 0
        let received = 0
        return update.download((event) => {
          if (event.event === 'Started') total = event.data.contentLength ?? 0
          if (event.event === 'Progress') received += event.data.chunkLength
          if (total > 0) onProgress(Math.min(received / total, 1))
        })
      },
      install: () => update.install(),
    }
  }

  relaunch(): Promise<void> {
    return relaunch()
  }
}
