import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useServices } from '../../../app/providers/AppProvider'
import { useAppStore } from '../../../app/store/appStore'
import {
  CellUpdate,
  ChangedInJiraError,
  Removed,
  TimesheetData,
} from '../../../application/services/TimesheetService'
import { DateRange, datesIn } from '../../../domain/balance/Period'
import {
  Grid,
  GridCell,
  GridRow,
  Suggestion,
  Worklog,
  buildGrid,
  emptyCell,
} from '../../../domain/timesheet/Grid'
import { normalizeIssueKey } from '../../../domain/timesheet/Timesheet'
import { WorklogInput } from '../../../infrastructure/jira/JiraClient'
import { formatHours } from '../../../shared/duration'

const SAVED_FLASH_MS = 1200

export type CellStatus =
  { state: 'saving' } | { state: 'saved' } | { state: 'error'; message: string }

export interface UndoEntry {
  removed: Removed
  label: string
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))
const lockKey = (issueKey: string, date: string) => `${issueKey}|${date}`
export const cellKey = (row: GridRow, date: string) => `${row.key}|${date}`

function mergeOrder(previous: string[], keys: string[]): string[] {
  const missing = keys.filter((k) => !previous.includes(k))
  return missing.length === 0 ? previous : [...previous, ...missing]
}

export function useTimesheet(range: DateRange) {
  const { timesheetService, jiraClient } = useServices()
  const tasks = useAppStore((s) => s.tasks)
  const activeSessionId = useAppStore((s) => s.activeSession?.id)
  const [data, setData] = useState<TimesheetData | null>(null)
  const [loadedRange, setLoadedRange] = useState<DateRange | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadCount, setReloadCount] = useState(0)
  const [isRefreshing, setRefreshing] = useState(false)
  const [order, setOrder] = useState<string[]>([])
  const [added, setAdded] = useState<string[]>([])
  const [targets, setTargets] = useState<Record<string, string>>({})
  const [statuses, setStatuses] = useState<Record<string, CellStatus>>({})
  const [undo, setUndo] = useState<UndoEntry | null>(null)
  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null)
  // The latest worklogs of cells changed since loading, read synchronously so that sending
  // several cells in a row never checks against a value the table has not re-rendered yet
  const fresh = useRef(new Map<string, Worklog[]>())

  const dates = useMemo(() => datesIn(range), [range])
  const isCurrent = loadedRange?.from === range.from && loadedRange?.to === range.to
  const loadedRef = useRef(loadedRange)
  loadedRef.current = loadedRange

  useEffect(() => {
    let isStale = false
    ;(async () => {
      let isShown = false
      try {
        const isConnected = (await jiraClient.getAccount()) !== null
        const saved = isConnected ? jiraClient.cachedReport(range.from, range.to) : null
        if (saved) {
          // The last copy shows at once; writes still check Jira, so editing it stays safe
          const quick = await timesheetService.load(range, tasks, true, saved)
          if (isStale) return
          show(quick)
          isShown = true
          setRefreshing(true)
        }
        const loaded = await timesheetService.load(range, tasks, isConnected)
        if (isStale) return
        if (isShown) setData((d) => keepWritten(loaded, d))
        else show(loaded)
        setError(null)
      } catch (e) {
        if (isStale) return
        setError(isShown ? `Showing the last copy read. ${messageOf(e)}` : messageOf(e))
      } finally {
        if (!isStale) setRefreshing(false)
      }
    })()
    return () => {
      isStale = true
    }
    // Tasks are read again with the tracked time below; reloading Jira for them is not needed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, reloadCount, jiraClient, timesheetService])

  function show(loaded: TimesheetData) {
    fresh.current.clear()
    setOrder([])
    setStatuses({})
    setData(loaded)
    setLoadedRange(range)
    setError(null)
  }

  /** The fresh read, except cells written while it was on its way: those are newer. */
  function keepWritten(loaded: TimesheetData, current: TimesheetData | null): TimesheetData {
    const summaries = { ...current?.summaries, ...loaded.summaries }
    if (fresh.current.size === 0) return { ...loaded, summaries }
    const written = new Set(fresh.current.keys())
    const dates = new Set([...written].map((key) => key.slice(key.indexOf('|') + 1)))
    return {
      ...loaded,
      summaries,
      worklogs: [
        ...loaded.worklogs.filter((w) => !written.has(lockKey(w.issueKey, w.date))),
        ...[...fresh.current.values()].flat(),
      ],
      links: [
        ...loaded.links.filter((l) => !dates.has(l.date)),
        ...(current?.links ?? []).filter((l) => dates.has(l.date)),
      ],
    }
  }

  // A session that ends adds tracked time; Jira does not change, so only read the sessions
  useEffect(() => {
    const range = loadedRef.current
    if (!range) return
    let isStale = false
    timesheetService
      .loadTracked(range, tasks)
      .then((tracked) => {
        if (!isStale && loadedRef.current === range) setData((d) => (d ? { ...d, ...tracked } : d))
      })
      .catch((e) => !isStale && setError(messageOf(e)))
    return () => {
      isStale = true
    }
  }, [activeSessionId, tasks, timesheetService])

  const grid: Grid | null = useMemo(() => {
    if (!data || !isCurrent) return null
    return buildGrid(dates, data.worklogs, data.suggestions, data.links, data.summaries, [
      ...order,
      ...added,
    ])
  }, [data, isCurrent, dates, order, added])

  // Rows found by a write join the end of the table, so nothing moves under the cursor
  if (grid) {
    const merged = mergeOrder(
      order,
      grid.rows.map((r) => r.key),
    )
    if (merged !== order) setOrder(merged)
  }

  const dismissUndo = useCallback(() => setUndo(null), [])

  const gridRef = useRef(grid)
  gridRef.current = grid

  function setStatus(keys: string[], status: CellStatus | null) {
    setStatuses((current) => {
      const next = { ...current }
      for (const key of keys) {
        if (status) next[key] = status
        else delete next[key]
      }
      return next
    })
  }

  const apply = useCallback((update: CellUpdate) => {
    fresh.current.set(lockKey(update.issueKey, update.date), update.worklogs)
    setData((d) =>
      d
        ? {
            ...d,
            worklogs: [
              ...d.worklogs.filter(
                (w) => !(w.issueKey === update.issueKey && w.date === update.date),
              ),
              ...update.worklogs,
            ],
            links: [...d.links.filter((l) => l.date !== update.date), ...update.links],
          }
        : d,
    )
  }, [])

  function worklogsOf(issueKey: string, date: string): Worklog[] {
    const cached = fresh.current.get(lockKey(issueKey, date))
    if (cached) return cached
    return gridRef.current?.rows.find((r) => r.key === issueKey)?.cells[date]?.worklogs ?? []
  }

  function cellOf(row: GridRow, date: string): GridCell {
    return row.cells[date] ?? emptyCell()
  }

  async function ensureSummary(issueKey: string) {
    if (data?.summaries[issueKey] !== undefined) return
    const summary = await timesheetService.getIssueSummary(issueKey).catch(() => null)
    if (summary) {
      setData((d) => (d ? { ...d, summaries: { ...d.summaries, [issueKey]: summary } } : d))
    }
  }

  /** Runs one write, then shows what Jira has, even when the write failed halfway. */
  async function run(
    keys: string[],
    issueKey: string,
    date: string,
    write: () => Promise<CellUpdate>,
  ): Promise<boolean> {
    setStatus(keys, { state: 'saving' })
    try {
      apply(await write())
      setStatus(keys, { state: 'saved' })
      setTimeout(() => {
        setStatuses((current) => {
          const next = { ...current }
          for (const key of keys) if (next[key]?.state === 'saved') delete next[key]
          return next
        })
      }, SAVED_FLASH_MS)
      return true
    } catch (e) {
      if (e instanceof ChangedInJiraError) apply(e.update)
      else {
        await timesheetService
          .getCell(issueKey, date)
          .then(apply)
          .catch(() => {})
      }
      setStatus(keys, { state: 'error', message: messageOf(e) })
      return false
    }
  }

  function targetOf(row: GridRow): string | null {
    return row.issueKey ?? normalizeIssueKey(targets[row.label ?? ''] ?? '')
  }

  /** Sends the tracked time of a cell, optionally with values typed over it. */
  async function accept(row: GridRow, date: string, override: Partial<WorklogInput> = {}) {
    const cell = cellOf(row, date)
    const key = cellKey(row, date)
    if (cell.outdated) {
      const { suggestion, worklog } = cell.outdated
      return run([key], worklog.issueKey, date, () =>
        timesheetService.updateWorklog(
          worklog.issueKey,
          date,
          worklogsOf(worklog.issueKey, date),
          worklog.id,
          {
            startedAt: worklog.startedAt,
            comment: worklog.comment,
            seconds: suggestion.seconds,
            ...override,
          },
          suggestion,
        ),
      )
    }
    if (!cell.pending) return false
    const issueKey = targetOf(row)
    if (!issueKey) {
      setStatus([key], { state: 'error', message: 'Type the ticket for this time first' })
      const label = CSS.escape(`Ticket for ${row.label}`)
      document.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)?.focus()
      return false
    }
    const s: Suggestion = cell.pending
    const input = { startedAt: s.startedAt, seconds: s.seconds, comment: null, ...override }
    const ok = await run([key, lockKey(issueKey, date)], issueKey, date, () =>
      timesheetService.addWorklog(issueKey, date, worklogsOf(issueKey, date), input, s),
    )
    if (ok && !row.issueKey) void ensureSummary(issueKey)
    return ok
  }

  /** Sets a cell's total typed in the table; zero deletes its worklogs. */
  async function commit(row: GridRow, date: string, seconds: number) {
    const cell = cellOf(row, date)
    if (!row.issueKey) {
      if (seconds > 0) await accept(row, date, { seconds })
      return
    }
    if (seconds === 0) {
      if (cell.worklogs.length > 0) await remove(row.issueKey, date, cell.worklogs)
      return
    }
    if (seconds === cell.seconds) return
    const issueKey = row.issueKey
    const ack = cell.pending ?? cell.outdated?.suggestion ?? null
    await run([cellKey(row, date)], issueKey, date, () =>
      timesheetService.setCell(issueKey, date, worklogsOf(issueKey, date), seconds, ack),
    )
  }

  async function addWorklog(
    issueKey: string,
    date: string,
    input: WorklogInput,
    statusKey: string,
  ) {
    return run([statusKey], issueKey, date, () =>
      timesheetService.addWorklog(issueKey, date, worklogsOf(issueKey, date), input, null),
    )
  }

  async function updateWorklog(worklog: Worklog, input: WorklogInput, ack: Suggestion | null) {
    const { issueKey, date } = worklog
    return run([worklog.id], issueKey, date, () =>
      timesheetService.updateWorklog(
        issueKey,
        date,
        worklogsOf(issueKey, date),
        worklog.id,
        input,
        ack,
      ),
    )
  }

  async function remove(issueKey: string, date: string, worklogs: Worklog[]) {
    const keys = [lockKey(issueKey, date), ...worklogs.map((w) => w.id)]
    let removed: Removed | null = null
    await run(keys, issueKey, date, async () => {
      const result = await timesheetService.deleteWorklogs(
        issueKey,
        date,
        worklogsOf(issueKey, date),
        worklogs.map((w) => w.id),
      )
      removed = result.removed
      return result.update
    })
    if (removed) {
      const seconds = worklogs.reduce((sum, w) => sum + w.seconds, 0)
      setUndo({ removed, label: `${formatHours(seconds)} on ${issueKey}` })
    }
  }

  async function restore(entry: UndoEntry) {
    setUndo(null)
    const { issueKey, date } = entry.removed
    await run([lockKey(issueKey, date)], issueKey, date, () =>
      timesheetService.restore(entry.removed),
    )
  }

  /** Cells whose tracked time can be sent now: time without a ticket waits for one. */
  function sendable(only?: string) {
    if (!grid) return []
    return grid.rows.flatMap((row) =>
      dates
        .filter((date) => !only || date === only)
        .filter((date) => {
          const c = row.cells[date]
          return c.outdated || (c.pending && targetOf(row))
        })
        .map((date) => ({ row, date })),
    )
  }

  /** Sends every waiting cell, one at a time, so each one reads Jira before writing. */
  async function acceptAll(only?: string) {
    const jobs = sendable(only)
    if (jobs.length === 0) return
    setBulk({ done: 0, total: jobs.length })
    for (const [i, { row, date }] of jobs.entries()) {
      await accept(row, date)
      setBulk({ done: i + 1, total: jobs.length })
    }
    setBulk(null)
  }

  async function addTicket(text: string): Promise<string | null> {
    const issueKey = normalizeIssueKey(text)
    if (!issueKey) return 'Type a ticket key like PROJ-123'
    if (grid?.rows.some((r) => r.key === issueKey)) return null
    let summary: string | null
    try {
      summary = await timesheetService.getIssueSummary(issueKey)
    } catch (e) {
      return messageOf(e)
    }
    if (summary === null) return 'Ticket not found, or you have no access to it'
    setData((d) => (d ? { ...d, summaries: { ...d.summaries, [issueKey]: summary } } : d))
    setAdded((current) => [...current, issueKey])
    return null
  }

  return {
    data: isCurrent ? data : null,
    grid,
    dates,
    error,
    isLoading: !isCurrent && !error,
    isRefreshing,
    statuses,
    targets,
    setTarget: (label: string, text: string) => setTargets((t) => ({ ...t, [label]: text })),
    targetOf,
    undo,
    dismissUndo,
    bulk,
    sendableCount: sendable().length,
    reload: () => setReloadCount((n) => n + 1),
    accept,
    acceptAll,
    commit,
    addWorklog,
    updateWorklog,
    remove,
    restore,
    addTicket,
  }
}

export type Timesheet = ReturnType<typeof useTimesheet>
