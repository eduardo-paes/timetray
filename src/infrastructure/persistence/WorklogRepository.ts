import Database from '@tauri-apps/plugin-sql'
import { WorklogLink } from '../../domain/timesheet/Grid'

interface SentWorklogRow {
  worklog_id: string
  date: string
  source: string
  issue_key: string
  suggested_seconds: number
}

export class WorklogRepository {
  constructor(private db: Database) {}

  findByDate(date: string): Promise<WorklogLink[]> {
    return this.findByRange(date, date)
  }

  async findByRange(from: string, to: string): Promise<WorklogLink[]> {
    const rows = await this.db.select<SentWorklogRow[]>(
      'SELECT * FROM worklogs WHERE date >= ? AND date <= ?',
      [from, to],
    )
    return rows.map((r) => ({
      worklogId: r.worklog_id,
      date: r.date,
      source: r.source,
      issueKey: r.issue_key,
      suggestedSeconds: r.suggested_seconds,
    }))
  }

  /** Tracked time links to one worklog, so a link to one deleted in Jira is replaced. */
  async save(w: WorklogLink): Promise<void> {
    await this.db.execute('DELETE FROM worklogs WHERE date = ? AND source = ?', [w.date, w.source])
    await this.db.execute(
      `INSERT OR REPLACE INTO worklogs (worklog_id, date, source, issue_key, suggested_seconds)
       VALUES (?, ?, ?, ?, ?)`,
      [w.worklogId, w.date, w.source, w.issueKey, w.suggestedSeconds],
    )
  }
}
