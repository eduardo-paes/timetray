import { describe, expect, it, vi } from 'vitest'
import { BalanceSettings } from '../../domain/balance/Balance'
import { BalanceService } from './BalanceService'

const found = { rate: 5.6, updatedAt: 1, nextUpdateAt: Date.now() + 3_600_000 }

function setup(saved: Partial<BalanceSettings>) {
  let stored: string | undefined = JSON.stringify({
    hourlyRate: 20,
    sourceCurrency: 'USD',
    targetCurrency: 'BRL',
    conversionRate: 5,
    ...saved,
  })
  const repo = {
    get: async () => stored,
    set: async (_key: string, value: string) => {
      stored = value
    },
  }
  const getRate = vi.fn(async () => found)
  return { service: new BalanceService(repo, { getRate }), getRate }
}

describe('refreshRate', () => {
  it('replaces an outdated rate and then waits for the next update', async () => {
    const { service, getRate } = setup({})
    expect(await service.refreshRate([])).toBe(true)
    expect((await service.getSettings([])).conversionRate).toBe(5.6)
    expect(await service.refreshRate([])).toBe(false)
    expect(getRate).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['the rate is manual', { isAutoRate: false }],
    ['nothing is converted', { targetCurrency: 'USD' }],
    ['the balance is not set up', { hourlyRate: 0 }],
  ])('stays offline when %s', async (_, saved) => {
    const { service, getRate } = setup(saved)
    expect(await service.refreshRate([])).toBe(false)
    expect(getRate).not.toHaveBeenCalled()
  })

  it('replaces a manual rate only when forced, and leaves it manual', async () => {
    const { service, getRate } = setup({ isAutoRate: false })
    expect(await service.refreshRate([], true)).toBe(true)
    expect(await service.getSettings([])).toMatchObject({ isAutoRate: false, conversionRate: 5.6 })
    expect(getRate).toHaveBeenCalledWith('USD', 'BRL', true)
  })

  it('keeps the saved rate when the request fails', async () => {
    const { service, getRate } = setup({})
    getRate.mockRejectedValueOnce(new Error('offline'))
    await expect(service.refreshRate([])).rejects.toThrow('offline')
    expect((await service.getSettings([])).conversionRate).toBe(5)
  })

  it('does not overwrite settings saved during the request', async () => {
    const { service, getRate } = setup({})
    getRate.mockImplementationOnce(async () => {
      const settings = await service.getSettings([])
      await service.saveSettings({ ...settings, isAutoRate: false, conversionRate: 7 })
      return found
    })
    expect(await service.refreshRate([])).toBe(false)
    expect((await service.getSettings([])).conversionRate).toBe(7)
  })
})
