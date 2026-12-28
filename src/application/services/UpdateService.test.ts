import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UpdateService } from './UpdateService'

const MINUTE = 60_000
const HOUR = 60 * MINUTE

function setup() {
  const stored = new Map<string, string>()
  const settings = {
    get: async (key: string) => stored.get(key),
    set: async (key: string, value: string) => void stored.set(key, value),
  }
  const updater = {
    getCurrentVersion: async () => '1.0.0',
    check: vi.fn(async () => null),
    relaunch: vi.fn(async () => {}),
  }
  const update = {
    version: '1.1.0',
    notes: '',
    download: vi.fn(async (onProgress: (ratio: number) => void) => onProgress(0.5)),
    install: vi.fn(async () => {}),
  }
  // A second service on the same settings stands for the app after the restart
  const start = () => new UpdateService(updater, settings)
  return { service: start(), start, updater, update }
}

beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-28T12:00:00Z') }))
afterEach(() => void vi.useRealTimers())

describe('isCheckDue', () => {
  it('is due on start and again a day after a successful check', async () => {
    const { service } = setup()
    expect(service.isCheckDue()).toBe(true)
    await service.check()
    vi.advanceTimersByTime(23 * HOUR)
    expect(service.isCheckDue()).toBe(false)
    vi.advanceTimersByTime(HOUR)
    expect(service.isCheckDue()).toBe(true)
  })

  it('stays due after a failed check', async () => {
    const { service, updater } = setup()
    updater.check.mockRejectedValueOnce(new Error('offline'))
    await expect(service.check()).rejects.toThrow('offline')
    expect(service.isCheckDue()).toBe(true)
  })
})

describe('install', () => {
  it('downloads, installs and restarts, reporting each step', async () => {
    const { service, updater, update } = setup()
    const onProgress = vi.fn()
    await service.install(update, onProgress)
    expect(onProgress.mock.calls.map(([p]) => p)).toEqual([
      { step: 'downloading', ratio: 0 },
      { step: 'downloading', ratio: 0.5 },
      { step: 'installing' },
    ])
    expect(updater.relaunch).toHaveBeenCalledOnce()
  })

  it('lets the next start, and only that one, know about the restart', async () => {
    const { service, start, update } = setup()
    await service.install(update, () => {})
    expect(await start().takeUpdateRestart()).toBe(true)
    expect(await start().takeUpdateRestart()).toBe(false)
  })

  it('marks the restart before installing, since Windows exits there', async () => {
    const { service, start, update } = setup()
    let seen = false
    update.install.mockImplementationOnce(async () => {
      seen = await start().takeUpdateRestart()
    })
    await service.install(update, () => {})
    expect(seen).toBe(true)
  })

  it('counts from the end of a long installation', async () => {
    const { service, start, update } = setup()
    update.install.mockImplementationOnce(async () => void vi.advanceTimersByTime(HOUR))
    await service.install(update, () => {})
    expect(await start().takeUpdateRestart()).toBe(true)
  })

  it('does not count a start long after the installation', async () => {
    const { service, start, update } = setup()
    await service.install(update, () => {})
    vi.advanceTimersByTime(HOUR)
    expect(await start().takeUpdateRestart()).toBe(false)
  })

  it('leaves no mark when the installation fails', async () => {
    const { service, start, updater, update } = setup()
    update.install.mockRejectedValueOnce(new Error('cancelled'))
    await expect(service.install(update, () => {})).rejects.toThrow('cancelled')
    expect(updater.relaunch).not.toHaveBeenCalled()
    expect(await start().takeUpdateRestart()).toBe(false)
  })
})
