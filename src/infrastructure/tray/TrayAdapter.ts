import { TrayIcon } from '@tauri-apps/api/tray'
import { Menu, IconMenuItem, PredefinedMenuItem } from '@tauri-apps/api/menu'
import { exit } from '@tauri-apps/plugin-process'
import { Task } from '../../domain/task/Task'
import { WorkSession, elapsedSeconds } from '../../domain/session/WorkSession'
import { formatDurationShort } from '../../shared/utils'

// --- Icon helpers: canvas → PNG Uint8Array ---

const _colorIconCache = new Map<string, Uint8Array>()

function pngBytes(draw: (ctx: CanvasRenderingContext2D, s: number) => void, size = 14): Uint8Array {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  draw(canvas.getContext('2d')!, size)
  const b64 = canvas.toDataURL('image/png').split(',')[1]
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function colorDotIcon(color: string | null): Uint8Array {
  const c = color ?? '#6b7280'
  if (!_colorIconCache.has(c)) {
    _colorIconCache.set(c, pngBytes((ctx, s) => {
      ctx.beginPath()
      ctx.arc(s / 2, s / 2, s / 2 - 1, 0, Math.PI * 2)
      ctx.fillStyle = c
      ctx.fill()
    }))
  }
  return _colorIconCache.get(c)!
}

let _stopIcon: Uint8Array | undefined
function stopIcon(): Uint8Array {
  return (_stopIcon ??= pngBytes((ctx, s) => {
    const pad = 3, r = 2
    ctx.strokeStyle = 'rgba(255,255,255,0.65)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.roundRect(pad, pad, s - 2 * pad, s - 2 * pad, r)
    ctx.stroke()
  }))
}

let _dashIcon: Uint8Array | undefined
function dashboardIcon(): Uint8Array {
  return (_dashIcon ??= pngBytes((ctx, s) => {
    ctx.fillStyle = 'rgba(255,255,255,0.75)'
    const pad = 2, gap = 1.5
    const cell = Math.floor((s - 2 * pad - gap) / 2)
    const r = 1
    const offsets: [number, number][] = [
      [pad, pad],
      [pad + cell + gap, pad],
      [pad, pad + cell + gap],
      [pad + cell + gap, pad + cell + gap],
    ]
    for (const [x, y] of offsets) {
      ctx.beginPath()
      ctx.roundRect(x, y, cell, cell, r)
      ctx.fill()
    }
  }))
}

let _exitIcon: Uint8Array | undefined
function exitIcon(): Uint8Array {
  return (_exitIcon ??= pngBytes((ctx, s) => {
    const scale = s / 24
    const cx = 12 * scale, cy = 12 * scale
    const r = 9 * scale
    const topY = 2 * scale
    const gapHalfAngle = Math.PI / 4

    ctx.strokeStyle = 'rgba(255,255,255,0.75)'
    ctx.lineWidth = 1.5
    ctx.lineCap = 'round'

    ctx.beginPath()
    ctx.moveTo(cx, topY)
    ctx.lineTo(cx, cy)
    ctx.stroke()

    ctx.beginPath()
    ctx.arc(cx, cy, r, -Math.PI / 2 + gapHalfAngle, -Math.PI / 2 - gapHalfAngle + 2 * Math.PI)
    ctx.stroke()
  }))
}

// Copper arc icon — matches the app's Obsidian+Copper identity.
// 270° arc clockwise from 12→9 o'clock with a bright end-dot.
let _appTrayIcon: Uint8Array | undefined
function appTrayIcon(): Uint8Array {
  return (_appTrayIcon ??= pngBytes((ctx, s) => {
    const cx = s / 2
    const r = s / 2 - 1.5
    const sw = Math.max(2, s * 0.19)

    // Dark track
    ctx.beginPath()
    ctx.arc(cx, cx, r, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'
    ctx.lineWidth = sw
    ctx.stroke()

    // Copper arc: 270° CW from 12 o'clock (−π/2) to 9 o'clock (π)
    ctx.beginPath()
    ctx.arc(cx, cx, r, -Math.PI / 2, Math.PI, false)
    ctx.strokeStyle = '#C87A2B'
    ctx.lineWidth = sw
    ctx.lineCap = 'round'
    ctx.stroke()

    // Bright indicator dot at 9 o'clock (end of arc)
    ctx.beginPath()
    ctx.arc(cx - r, cx, sw * 0.62, 0, Math.PI * 2)
    ctx.fillStyle = '#E89A47'
    ctx.fill()
  }, 32))
}

// --- TrayAdapter ---

export class TrayAdapter {
  private tray: TrayIcon | null = null
  private refreshInterval: ReturnType<typeof setInterval> | null = null

  private taskItems = new Map<string, IconMenuItem>()
  private stopItem: IconMenuItem | null = null
  private builtTaskIds: string[] = []

  private onTaskClick?: (taskId: string) => void | Promise<void>
  private onStop?: () => void | Promise<void>

  setHandlers(
    onTaskClick: (taskId: string) => void | Promise<void>,
    onStop: () => void | Promise<void>,
  ): void {
    this.onTaskClick = onTaskClick
    this.onStop = onStop
  }

  async init(): Promise<void> {
    try {
      this.tray = await TrayIcon.getById('timetray-main')
      await this.tray?.setIcon(appTrayIcon())
    } catch {
      // will retry on first rebuild
    }
  }

  private async getTray(): Promise<TrayIcon | null> {
    if (this.tray) return this.tray
    try {
      this.tray = await TrayIcon.getById('timetray-main')
    } catch {
      // ignore
    }
    return this.tray
  }

  private taskLabel(task: Task, isActive: boolean, activeSession: WorkSession | null): string {
    const elapsed = isActive ? elapsedSeconds(activeSession!) : 0
    const timer = isActive ? `  ${formatDurationShort(elapsed)}` : ''
    return `${task.name}${timer}`
  }

  private async updateTooltip(tasks: Task[], activeSession: WorkSession | null): Promise<void> {
    const tray = await this.getTray()
    if (!tray) return
    if (activeSession) {
      const activeTask = tasks.find((t) => t.id === activeSession.taskId)
      const label = activeTask?.name ?? activeSession.title ?? 'Tracking'
      const elapsed = elapsedSeconds(activeSession)
      await tray.setTooltip(`TimeTray — ${label} ${formatDurationShort(elapsed)}`)
    } else {
      await tray.setTooltip('TimeTray — No active task')
    }
  }

  // Full rebuild: recreates the native menu. Only when task list changes.
  private async fullRebuild(tasks: Task[], activeSession: WorkSession | null): Promise<void> {
    this.taskItems.clear()
    const taskMenuItems: IconMenuItem[] = []

    for (const task of tasks) {
      const isActive = activeSession?.taskId === task.id
      const taskId = task.id
      const item = await IconMenuItem.new({
        id: `task:${taskId}`,
        text: this.taskLabel(task, isActive, activeSession),
        enabled: !isActive,
        icon: colorDotIcon(task.color),
        action: () => { void this.onTaskClick?.(taskId) },
      })
      this.taskItems.set(task.id, item)
      taskMenuItems.push(item)
    }

    this.stopItem = await IconMenuItem.new({
      id: 'tray:stop',
      text: activeSession ? 'Stop Tracking' : 'No Active Task',
      enabled: !!activeSession,
      icon: stopIcon(),
      action: () => { void this.onStop?.() },
    })

    const menu = await Menu.new({
      items: [
        ...taskMenuItems,
        await PredefinedMenuItem.new({ item: 'Separator' }),
        this.stopItem,
        await PredefinedMenuItem.new({ item: 'Separator' }),
        await IconMenuItem.new({
          id: 'tray:show',
          text: 'Open Dashboard',
          icon: dashboardIcon(),
        }),
        await IconMenuItem.new({
          id: 'tray:exit',
          text: 'Exit',
          icon: exitIcon(),
          action: () => { void exit(0) },
        }),
      ],
    })

    const tray = await this.getTray()
    if (tray) await tray.setMenu(menu)
    await this.updateTooltip(tasks, activeSession)
  }

  // Light update: setText/setEnabled on cached items — does NOT call setMenu(),
  // so an open tray menu is never dismissed by the 1-second tick.
  private async updateItems(tasks: Task[], activeSession: WorkSession | null): Promise<void> {
    for (const task of tasks) {
      const item = this.taskItems.get(task.id)
      if (!item) continue
      const isActive = activeSession?.taskId === task.id
      await item.setText(this.taskLabel(task, isActive, activeSession))
      await item.setEnabled(!isActive)
    }
    if (this.stopItem) {
      await this.stopItem.setText(activeSession ? 'Stop Tracking' : 'No Active Task')
      await this.stopItem.setEnabled(!!activeSession)
    }
    await this.updateTooltip(tasks, activeSession)
  }

  async rebuild(tasks: Task[], activeSession: WorkSession | null): Promise<void> {
    try {
      const enabled = tasks.filter((t) => t.enabled)
      const ids = enabled.map((t) => t.id)
      const needsFull = ids.join('\0') !== this.builtTaskIds.join('\0')

      if (needsFull) {
        await this.fullRebuild(enabled, activeSession)
        this.builtTaskIds = ids
      } else {
        await this.updateItems(enabled, activeSession)
      }
    } catch (err) {
      console.error('[TrayAdapter] rebuild error:', err)
    }
  }

  startRefreshLoop(getState: () => { tasks: Task[]; activeSession: WorkSession | null }): void {
    if (this.refreshInterval) return
    this.refreshInterval = setInterval(async () => {
      const { tasks, activeSession } = getState()
      await this.rebuild(tasks, activeSession)
    }, 1000)
  }

  stopRefreshLoop(): void {
    if (this.refreshInterval) {
      clearInterval(this.refreshInterval)
      this.refreshInterval = null
    }
  }
}

export const trayAdapter = new TrayAdapter()
