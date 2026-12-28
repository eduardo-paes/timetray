import { SettingsRepository } from '../../infrastructure/persistence/SettingsRepository'
import { BalanceSettings, parseBalanceSettings } from '../../domain/balance/Balance'
import { Task } from '../../domain/task/Task'

const SETTINGS_KEY = 'balanceSettings'

export class BalanceService {
  constructor(private settingsRepo: Pick<SettingsRepository, 'get' | 'set'>) {}

  async getSettings(tasks: Task[]): Promise<BalanceSettings> {
    return parseBalanceSettings(await this.settingsRepo.get(SETTINGS_KEY), tasks)
  }

  async saveSettings(settings: BalanceSettings): Promise<void> {
    await this.settingsRepo.set(SETTINGS_KEY, JSON.stringify(settings))
  }
}
