import { SettingsRepository } from '../../infrastructure/persistence/SettingsRepository'
import { ExchangeRate, ExchangeRateClient } from '../../infrastructure/rates/ExchangeRateClient'
import { BalanceSettings, parseBalanceSettings } from '../../domain/balance/Balance'
import { Task } from '../../domain/task/Task'

const SETTINGS_KEY = 'balanceSettings'

export class BalanceService {
  constructor(
    private settingsRepo: Pick<SettingsRepository, 'get' | 'set'>,
    private rates: Pick<ExchangeRateClient, 'getRate'>,
  ) {}

  async getSettings(tasks: Task[]): Promise<BalanceSettings> {
    return parseBalanceSettings(await this.settingsRepo.get(SETTINGS_KEY), tasks)
  }

  async saveSettings(settings: BalanceSettings): Promise<void> {
    await this.settingsRepo.set(SETTINGS_KEY, JSON.stringify(settings))
  }

  getRate(from: string, to: string, isForced = false): Promise<ExchangeRate> {
    return this.rates.getRate(from, to, isForced)
  }

  /**
   * Saves the current rate when the saved one is outdated. Forced, it also replaces a fresh or
   * manual one. Returns whether it saved anything.
   */
  async refreshRate(tasks: Task[], isForced = false): Promise<boolean> {
    const { hourlyRate, isAutoRate, rateNextUpdateAt, sourceCurrency, targetCurrency } =
      await this.getSettings(tasks)
    const isDue = isForced || (isAutoRate && rateNextUpdateAt <= Date.now())
    if (hourlyRate <= 0 || sourceCurrency === targetCurrency || !isDue) return false

    const found = await this.rates.getRate(sourceCurrency, targetCurrency, isForced)
    // Read again: the user may have saved other settings while the request was running
    const latest = await this.getSettings(tasks)
    if (
      (!latest.isAutoRate && !isForced) ||
      latest.sourceCurrency !== sourceCurrency ||
      latest.targetCurrency !== targetCurrency
    ) {
      return false
    }
    await this.saveSettings({
      ...latest,
      conversionRate: found.rate,
      rateUpdatedAt: found.updatedAt,
      rateNextUpdateAt: found.nextUpdateAt,
    })
    return true
  }
}
