import Database from '@tauri-apps/plugin-sql'

/** Links a worklog in Jira to the timesheet row it was sent from. */
export interface SentWorklog {
  worklogId: string
  date: string
  source: string
  issueKey: string
  suggestedSeconds: number
}

interface SentWorklogRow {
  worklog_id: string
  date: string
  source: string
  issue_key: string
  suggested_seconds: number
}

export class WorklogRepository {
  constructor(private db: Database) {}

  async findByDate(date: string): Promise<SentWorklog[]> {
    const rows = await this.db.select<SentWorklogRow[]>('SELECT * FROM worklogs WHERE date = ?', [
      date,
    ])
    return rows.map((r) => ({
      worklogId: r.worklog_id,
      date: r.date,
      source: r.source,
      issueKey: r.issue_key,
      suggestedSeconds: r.suggested_seconds,
    }))
  }

  /** A row links to one worklog, so a link to one deleted in Jira is replaced. */
  async save(w: SentWorklog): Promise<void> {
    await this.db.execute('DELETE FROM worklogs WHERE date = ? AND source = ?', [w.date, w.source])
    await this.db.execute(
      `INSERT OR REPLACE INTO worklogs (worklog_id, date, source, issue_key, suggested_seconds)
       VALUES (?, ?, ?, ?, ?)`,
      [w.worklogId, w.date, w.source, w.issueKey, w.suggestedSeconds],
    )
  }
}
