import { useEffect, useRef, useState } from 'react'
import { Download, Trash2, Upload, X } from 'lucide-react'
import { enable, disable, isEnabled } from '@tauri-apps/plugin-autostart'
import { save } from '@tauri-apps/plugin-dialog'
import { writeTextFile } from '@tauri-apps/plugin-fs'
import { useAppStore } from '../../../app/store/appStore'
import { useServices } from '../../../app/providers/AppProvider'
import { escapeCsv } from '../../../shared/csv'
import { daysAgo, todayString } from '../../../shared/utils'
import { BalanceSettings } from '../Balance/BalanceSettings'
import { UpdateSettings } from '../Update/UpdateSettings'
import { JiraSettings } from '../Jira/JiraSettings'

interface Props {
  onClose: () => void
  onSessionsChanged: () => void
  onShowUpdate: () => void
}

type Modal = 'export' | 'import' | 'clear' | null

// --- CSV helpers ---

function parseCsvLine(line: string): string[] {
  const result: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"'
        i++
      } else if (ch === '"') inQuotes = false
      else current += ch
    } else {
      if (ch === '"') inQuotes = true
      else if (ch === ',') {
        result.push(current)
        current = ''
      } else current += ch
    }
  }
  result.push(current)
  return result
}

// --- Shared modal shell ---

function Overlay({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 bg-obs-950/80 flex items-center justify-center z-50 p-4">
      {children}
    </div>
  )
}

function ModalCard({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  return (
    <div className="bg-obs-800 border border-obs-500 rounded-[12px] w-96 p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-steel-primary">{title}</h3>
        <button
          onClick={onClose}
          className="text-steel-disabled hover:text-steel-secondary transition-colors"
        >
          <X size={14} />
        </button>
      </div>
      {children}
    </div>
  )
}

// --- Export modal ---

function ExportModal({ onClose }: { onClose: () => void }) {
  const { sessionService } = useServices()
  const tasks = useAppStore((s) => s.tasks)
  const taskMap = new Map(tasks.map((t) => [t.id, t.name]))

  const [fromDate, setFromDate] = useState(daysAgo(30))
  const [toDate, setToDate] = useState(todayString())
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleExport() {
    setExporting(true)
    setError(null)
    try {
      const sessions = await sessionService.getSessionsByDateRange(fromDate, toDate)
      const completed = sessions.filter((s) => s.endedAt !== null)

      const header = 'id,task_name,started_at,ended_at,source,description'
      const rows = completed.map((s) =>
        [
          escapeCsv(s.id),
          escapeCsv(taskMap.get(s.taskId) ?? s.taskId),
          escapeCsv(s.startedAt),
          escapeCsv(s.endedAt!),
          escapeCsv(s.source),
          escapeCsv(s.description),
        ].join(','),
      )
      const csv = [header, ...rows].join('\n')

      const filePath = await save({
        defaultPath: `sessions_${fromDate}_${toDate}.csv`,
        filters: [{ name: 'CSV', extensions: ['csv'] }],
      })
      if (!filePath) return

      await writeTextFile(filePath, csv)
      onClose()
    } catch (e) {
      setError(String(e))
    } finally {
      setExporting(false)
    }
  }

  const inputCls =
    'w-full bg-obs-700 border border-obs-500 text-steel-secondary text-xs rounded-[6px] px-2 py-1.5 focus:outline-hidden focus:border-copper/60'
  const labelCls = 'text-[9px] text-steel-disabled uppercase tracking-widest block mb-1'

  return (
    <Overlay>
      <ModalCard title="Export Sessions" onClose={onClose}>
        <div className="space-y-3">
          <div>
            <label className={labelCls}>From</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>To</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className={inputCls}
            />
          </div>
          {error && <p className="text-[10px] text-red-400">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-xs text-steel-muted hover:text-steel-primary transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleExport}
            disabled={exporting || !fromDate || !toDate}
            className="px-3 py-1.5 text-xs bg-copper/20 border border-copper/40 text-copper-bright hover:bg-copper/30 rounded-[6px] transition-colors disabled:opacity-40"
          >
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
        </div>
      </ModalCard>
    </Overlay>
  )
}

// --- Import modal ---

function ImportModal({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const { taskService, sessionService } = useServices()
  const store = useAppStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<{ rows: string[][]; skipped: number } | null>(null)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function handleFile(file: File) {
    const reader = new FileReader()
    reader.onload = (e) => {
      const text = e.target?.result as string
      const lines = text.split('\n').filter((l) => l.trim())
      if (lines.length < 2) {
        setPreview({ rows: [], skipped: 0 })
        return
      }
      const dataLines = lines.slice(1)
      const parsed = dataLines.map(parseCsvLine)
      const valid = parsed.filter((r) => r.length >= 4 && r[2] && r[3])
      setPreview({ rows: valid, skipped: dataLines.length - valid.length })
    }
    reader.readAsText(file)
  }

  async function handleImport() {
    if (!preview || preview.rows.length === 0) return
    setImporting(true)
    setError(null)
    try {
      const tasksByName = new Map(store.tasks.map((t) => [t.name.toLowerCase(), t.id]))

      const rows: Array<{
        taskId: string
        startedAt: string
        endedAt: string
        source: string
        description: string | null
      }> = []

      for (const row of preview.rows) {
        const [, taskName, startedAt, endedAt, source, description] = row
        const nameKey = taskName.trim().toLowerCase()
        let taskId = tasksByName.get(nameKey)

        if (!taskId) {
          const newTask = await taskService.createTask({ name: taskName.trim(), color: '#7B8794' })
          store.upsertTask(newTask)
          taskId = newTask.id
          tasksByName.set(nameKey, taskId)
        }

        rows.push({
          taskId,
          startedAt: startedAt.trim(),
          endedAt: endedAt.trim(),
          source: source?.trim() || 'import',
          description: description?.trim() || null,
        })
      }

      await sessionService.importSessions(rows)
      onImported()
      onClose()
    } catch (e) {
      setError(String(e))
    } finally {
      setImporting(false)
    }
  }

  return (
    <Overlay>
      <ModalCard title="Import Sessions" onClose={onClose}>
        <div className="space-y-3">
          <input
            ref={fileRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) handleFile(f)
            }}
          />
          <button
            onClick={() => fileRef.current?.click()}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-[10px] border border-dashed border-obs-500 text-steel-disabled hover:text-steel-secondary hover:border-obs-400 text-xs transition-colors"
          >
            <Upload size={14} />
            {preview ? `${preview.rows.length} sessions ready` : 'Choose CSV file'}
          </button>
          {preview && (
            <div className="text-[10px] text-steel-muted space-y-0.5">
              <div>{preview.rows.length} sessions will be imported</div>
              {preview.skipped > 0 && (
                <div className="text-[#C75A52]">{preview.skipped} rows skipped (invalid)</div>
              )}
              <div className="text-steel-disabled">
                New tasks will be created for unrecognized task names.
              </div>
            </div>
          )}
          {error && <p className="text-[10px] text-red-400">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-xs text-steel-muted hover:text-steel-primary transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleImport}
            disabled={importing || !preview || preview.rows.length === 0}
            className="px-3 py-1.5 text-xs bg-copper/20 border border-copper/40 text-copper-bright hover:bg-copper/30 rounded-[6px] transition-colors disabled:opacity-40"
          >
            {importing ? 'Importing…' : 'Import'}
          </button>
        </div>
      </ModalCard>
    </Overlay>
  )
}

// --- Clear modal ---

function ClearModal({ onClose, onCleared }: { onClose: () => void; onCleared: () => void }) {
  const { sessionService } = useServices()
  const store = useAppStore()
  const [clearing, setClearing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleClear() {
    setClearing(true)
    setError(null)
    try {
      if (store.activeSession) {
        await sessionService.stopTracking()
        store.setActiveSession(null)
      }
      await sessionService.clearAllSessions()
      store.setDaySessions([])
      onCleared()
      onClose()
    } catch (e) {
      setError(String(e))
    } finally {
      setClearing(false)
    }
  }

  return (
    <Overlay>
      <ModalCard title="Clear All Sessions?" onClose={onClose}>
        <p className="text-xs text-steel-muted">
          This will permanently delete all your saved sessions. This action cannot be undone.
        </p>
        {error && <p className="text-[10px] text-red-400">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-xs text-steel-muted hover:text-steel-primary transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleClear}
            disabled={clearing}
            className="px-3 py-1.5 text-xs bg-red-500/20 border border-red-500/40 text-red-400 hover:bg-red-500/30 rounded-[6px] transition-colors disabled:opacity-40"
          >
            {clearing ? 'Clearing…' : 'Clear All'}
          </button>
        </div>
      </ModalCard>
    </Overlay>
  )
}

// --- Main panel ---

export function SettingsPanel({ onClose, onSessionsChanged, onShowUpdate }: Props) {
  const [autostart, setAutostart] = useState(false)
  const [autostartLoading, setAutostartLoading] = useState(true)
  const [modal, setModal] = useState<Modal>(null)

  useEffect(() => {
    isEnabled()
      .then(setAutostart)
      .catch(() => {})
      .finally(() => setAutostartLoading(false))
  }, [])

  async function toggleAutostart() {
    try {
      if (autostart) {
        await disable()
        setAutostart(false)
      } else {
        await enable()
        setAutostart(true)
      }
    } catch {
      // plugin may not be supported on this platform in dev mode
    }
  }

  const sectionLabel = 'text-[10px] text-steel-disabled uppercase tracking-widest mb-3 font-medium'
  const actionBtn =
    'w-full flex items-center gap-3 px-4 py-3 rounded-[10px] bg-obs-800 border border-obs-500 text-steel-secondary hover:bg-obs-700 hover:text-steel-primary text-sm transition-colors'

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-8 py-5 border-b border-obs-500/60 shrink-0">
        <h2 className="text-lg font-semibold text-steel-primary">Settings</h2>
        <button
          onClick={onClose}
          className="text-steel-disabled hover:text-steel-secondary transition-colors"
        >
          <X size={16} />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-8 py-6 space-y-8">
        {/* Startup */}
        <section>
          <p className={sectionLabel}>Startup</p>
          <div className="flex items-center justify-between px-4 py-3 rounded-[10px] bg-obs-800 border border-obs-500">
            <div>
              <div className="text-sm text-steel-secondary">Start with system</div>
              <div className="text-[10px] text-steel-disabled mt-0.5">
                Launch TimeTray automatically on login
              </div>
            </div>
            <button
              onClick={toggleAutostart}
              disabled={autostartLoading}
              className={`relative w-10 h-5 rounded-full transition-colors shrink-0 disabled:opacity-40 ${
                autostart ? 'bg-copper' : 'bg-obs-600'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                  autostart ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
        </section>

        <UpdateSettings onShowUpdate={onShowUpdate} />

        <BalanceSettings />

        <JiraSettings />

        {/* Data */}
        <section>
          <p className={sectionLabel}>Data</p>
          <div className="space-y-2">
            <button onClick={() => setModal('export')} className={actionBtn}>
              <Download size={15} className="text-steel-disabled shrink-0" />
              <div className="text-left">
                <div>Export Sessions</div>
                <div className="text-[10px] text-steel-disabled font-normal">
                  Download as CSV with a date range
                </div>
              </div>
            </button>

            <button onClick={() => setModal('import')} className={actionBtn}>
              <Upload size={15} className="text-steel-disabled shrink-0" />
              <div className="text-left">
                <div>Import Sessions</div>
                <div className="text-[10px] text-steel-disabled font-normal">
                  Load sessions from a CSV file
                </div>
              </div>
            </button>

            <button
              onClick={() => setModal('clear')}
              className={`${actionBtn} hover:text-red-400 hover:border-red-500/40`}
            >
              <Trash2 size={15} className="text-steel-disabled shrink-0" />
              <div className="text-left">
                <div>Clear All Sessions</div>
                <div className="text-[10px] text-steel-disabled font-normal">
                  Permanently delete all session history
                </div>
              </div>
            </button>
          </div>
        </section>
      </div>

      {/* Modals */}
      {modal === 'export' && <ExportModal onClose={() => setModal(null)} />}
      {modal === 'import' && (
        <ImportModal onClose={() => setModal(null)} onImported={onSessionsChanged} />
      )}
      {modal === 'clear' && (
        <ClearModal onClose={() => setModal(null)} onCleared={onSessionsChanged} />
      )}
    </div>
  )
}
