import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppUpdater } from './AppUpdater'

const { invoke, getBundleType, pluginDownload, pluginInstall } = vi.hoisted(() => ({
  invoke: vi.fn(async () => {}),
  getBundleType: vi.fn(),
  pluginDownload: vi.fn(async () => {}),
  pluginInstall: vi.fn(async () => {}),
}))

vi.mock('@tauri-apps/api/app', () => ({
  getVersion: vi.fn(),
  getBundleType,
  BundleType: { Deb: 'deb', Rpm: 'rpm', Nsis: 'nsis' },
}))
vi.mock('@tauri-apps/api/core', () => ({ invoke, Channel: class {} }))
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch: vi.fn() }))
vi.mock('@tauri-apps/plugin-updater', () => ({
  check: async () => ({ version: '9.9.9', download: pluginDownload, install: pluginInstall }),
}))

async function installUpdate() {
  const update = await new AppUpdater().check()
  await update?.download(() => {})
  await update?.install()
}

describe('AppUpdater', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('installs an RPM with our own command', async () => {
    getBundleType.mockResolvedValue('rpm')
    await installUpdate()
    expect(invoke).toHaveBeenCalledWith('rpm_update_download', expect.anything())
    expect(invoke).toHaveBeenCalledWith('rpm_update_install')
    expect(pluginInstall).not.toHaveBeenCalled()
  })

  it.each(['deb', 'nsis'])('lets the plugin install a %s package', async (bundle) => {
    getBundleType.mockResolvedValue(bundle)
    await installUpdate()
    expect(pluginDownload).toHaveBeenCalledTimes(1)
    expect(pluginInstall).toHaveBeenCalledTimes(1)
    expect(invoke).not.toHaveBeenCalled()
  })
})
