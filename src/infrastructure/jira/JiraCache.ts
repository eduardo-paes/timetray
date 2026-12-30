import type { JiraIssue, ReportedWorklog } from './JiraClient'

const STORAGE_KEY = 'timetray.jiraCache'
const MAX_REPORTS = 24
const MAX_TITLES = 2000

interface Stored {
  reports: Array<[string, ReportedWorklog[]]>
  assigned: JiraIssue[] | null
  titles: Array<[string, string]>
}

export type CacheStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function browserStorage(): CacheStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/**
 * The last answers Jira gave, kept across restarts, so pages show them at once while the
 * fresh answer loads. Never a source of truth: every write still reads Jira first.
 */
export class JiraCache {
  private reports = new Map<string, ReportedWorklog[]>()
  private assigned: JiraIssue[] | null = null
  private titles = new Map<string, string>()
  private saveTimer: ReturnType<typeof setTimeout> | null = null

  constructor(private storage: CacheStorage | null = browserStorage()) {
    try {
      const raw = storage?.getItem(STORAGE_KEY)
      if (!raw) return
      const stored = JSON.parse(raw) as Stored
      this.reports = new Map(stored.reports)
      this.assigned = stored.assigned
      this.titles = new Map(stored.titles)
    } catch {
      // A broken cache only costs one slower load
    }
  }

  report(from: string, to: string): ReportedWorklog[] | null {
    return this.reports.get(`${from}|${to}`) ?? null
  }

  setReport(from: string, to: string, entries: ReportedWorklog[]) {
    const key = `${from}|${to}`
    // Newest last, so the oldest range is the one dropped
    this.reports.delete(key)
    this.reports.set(key, entries)
    while (this.reports.size > MAX_REPORTS) this.reports.delete(this.reports.keys().next().value!)
    for (const w of entries) this.titles.set(w.issueKey, w.summary)
    this.save()
  }

  assignedIssues(): JiraIssue[] | null {
    return this.assigned
  }

  setAssigned(issues: JiraIssue[]) {
    this.assigned = issues
    for (const i of issues) this.titles.set(i.key, i.summary)
    this.save()
  }

  title(issueKey: string): string | undefined {
    return this.titles.get(issueKey)
  }

  setTitle(issueKey: string, title: string | null) {
    if (title === null) this.titles.delete(issueKey)
    else this.titles.set(issueKey, title)
    this.save()
  }

  clear() {
    this.reports.clear()
    this.assigned = null
    this.titles.clear()
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = null
    this.storage?.removeItem(STORAGE_KEY)
  }

  private save() {
    if (!this.storage || this.saveTimer) return
    // Several answers often arrive together; write them once
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null
      this.flush()
    }, 500)
  }

  flush() {
    if (!this.storage) return
    const titles = [...this.titles].slice(-MAX_TITLES)
    const stored: Stored = { reports: [...this.reports], assigned: this.assigned, titles }
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(stored))
    } catch {
      // Storage full: the cache stays in memory for this run
    }
  }
}
