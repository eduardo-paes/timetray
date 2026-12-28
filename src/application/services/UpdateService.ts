import { SettingsRepository } from '../../infrastructure/persistence/SettingsRepository'
import { AppUpdater, AvailableUpdate } from '../../infrastructure/updater/AppUpdater'

const RESTART_KEY = 'updateRestartAt'
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_RESTART_MS = 30 * 60 * 1000

export type InstallProgress = { step: 'downloading'; ratio: number } | { step: 'installing' }

export class UpdateService {
  private lastCheckAt = 0

  constructor(
    private updater: Pick<AppUpdater, 'getCurrentVersion' | 'check' | 'relaunch'>,
    private settingsRepo: Pick<SettingsRepository, 'get' | 'set'>,
  ) {}

  getCurrentVersion(): Promise<string> {
    return this.updater.getCurrentVersion()
  }

  async check(): Promise<AvailableUpdate | null> {
    const update = await this.updater.check()
    this.lastCheckAt = Date.now()
    return update
  }

  /** True on start and then once a day. A failed check stays due. */
  isCheckDue(): boolean {
    return Date.now() - this.lastCheckAt >= DAY_MS
  }

  async install(
    update: AvailableUpdate,
    onProgress: (progress: InstallProgress) => void,
  ): Promise<void> {
    onProgress({ step: 'downloading', ratio: 0 })
    await update.download((ratio) => onProgress({ step: 'downloading', ratio }))
    onProgress({ step: 'installing' })
    await this.markRestart()
    try {
      await update.install()
      // Again, because the system may have waited a long time for the password
      await this.markRestart()
      await this.updater.relaunch()
    } catch (e) {
      await this.settingsRepo.set(RESTART_KEY, '')
      throw e
    }
  }

  /** Whether an update has just restarted the app, so an open session is not a crash. */
  async takeUpdateRestart(): Promise<boolean> {
    const markedAt = Number(await this.settingsRepo.get(RESTART_KEY))
    if (!markedAt) return false
    await this.settingsRepo.set(RESTART_KEY, '')
    return Date.now() - markedAt < MAX_RESTART_MS
  }

  private markRestart(): Promise<void> {
    return this.settingsRepo.set(RESTART_KEY, String(Date.now()))
  }
}
