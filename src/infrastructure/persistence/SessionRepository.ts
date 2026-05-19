import Database from '@tauri-apps/plugin-sql'
import { WorkSession, WorkSessionRow, rowToSession } from '../../domain/session/WorkSession'
import { generateId, localDayBounds, nowIso } from '../../shared/utils'

export class SessionRepository {
  constructor(private db: Database) {}

  async findActive(): Promise<WorkSession | null> {
    const rows = await this.db.select<WorkSessionRow[]>(
      'SELECT * FROM sessions WHERE ended_at IS NULL ORDER BY started_at DESC LIMIT 1',
    )
    return rows[0] ? rowToSession(rows[0]) : null
  }

  async findById(id: string): Promise<WorkSession | null> {
    const rows = await this.db.select<WorkSessionRow[]>('SELECT * FROM sessions WHERE id = ?', [id])
    return rows[0] ? rowToSession(rows[0]) : null
  }

  async findByDate(dateStr: string): Promise<WorkSession[]> {
    const { start, end } = localDayBounds(dateStr)
    const rows = await this.db.select<WorkSessionRow[]>(
      `SELECT * FROM sessions
       WHERE started_at >= ? AND started_at <= ?
       ORDER BY started_at ASC`,
      [start, end],
    )
    return rows.map(rowToSession)
  }

  async findByDateRange(fromDate: string, toDate: string): Promise<WorkSession[]> {
    const { start } = localDayBounds(fromDate)
    const { end } = localDayBounds(toDate)
    const rows = await this.db.select<WorkSessionRow[]>(
      `SELECT * FROM sessions
       WHERE started_at >= ? AND started_at <= ?
       ORDER BY started_at ASC`,
      [start, end],
    )
    return rows.map(rowToSession)
  }

  async switchToTask(taskId: string, source: WorkSession['source']): Promise<WorkSession> {
    const now = nowIso()
    const newId = generateId()

    await this.db.execute('UPDATE sessions SET ended_at = ? WHERE ended_at IS NULL', [now])
    await this.db.execute(
      `INSERT INTO sessions (id, task_id, started_at, ended_at, source, created_at)
       VALUES (?, ?, ?, NULL, ?, ?)`,
      [newId, taskId, now, source, now],
    )

    return (await this.findById(newId))!
  }

  async start(taskId: string, source: WorkSession['source']): Promise<WorkSession> {
    const now = nowIso()
    const id = generateId()
    await this.db.execute(
      `INSERT INTO sessions (id, task_id, started_at, ended_at, source, created_at)
       VALUES (?, ?, ?, NULL, ?, ?)`,
      [id, taskId, now, source, now],
    )
    return (await this.findById(id))!
  }

  // Ends any active session and starts a new one with the given title and/or task.
  // At least one of title/taskId should be set; both null is allowed but produces a
  // session that's invisible in the UI.
  async startSession(
    opts: { title: string | null; taskId?: string | null },
    source: WorkSession['source'],
  ): Promise<WorkSession> {
    const now = nowIso()
    const id = generateId()
    await this.db.execute('UPDATE sessions SET ended_at = ? WHERE ended_at IS NULL', [now])
    await this.db.execute(
      `INSERT INTO sessions (id, task_id, started_at, ended_at, source, title, created_at)
       VALUES (?, ?, ?, NULL, ?, ?, ?)`,
      [id, opts.taskId ?? null, now, source, opts.title, now],
    )
    return (await this.findById(id))!
  }

  async end(sessionId: string): Promise<WorkSession> {
    await this.db.execute('UPDATE sessions SET ended_at = ? WHERE id = ?', [nowIso(), sessionId])
    return (await this.findById(sessionId))!
  }

  async endAll(): Promise<void> {
    await this.db.execute('UPDATE sessions SET ended_at = ? WHERE ended_at IS NULL', [nowIso()])
  }

  async resume(id: string): Promise<WorkSession> {
    const session = await this.findById(id)
    if (!session) throw new Error(`Session ${id} not found`)
    if (!session.endedAt) return session

    // Preserve the elapsed count: shift started_at forward so (now - started_at) equals
    // the elapsed time the session had when it ended. The wall-clock gap becomes a "pause".
    const elapsedMs = new Date(session.endedAt).getTime() - new Date(session.startedAt).getTime()
    const now = nowIso()
    const newStartedAt = new Date(Date.now() - elapsedMs).toISOString()

    await this.db.execute(
      'UPDATE sessions SET ended_at = ? WHERE ended_at IS NULL AND id != ?',
      [now, id],
    )
    await this.db.execute(
      'UPDATE sessions SET started_at = ?, ended_at = NULL WHERE id = ?',
      [newStartedAt, id],
    )

    return (await this.findById(id))!
  }

  async update(
    id: string,
    data: { description?: string | null; taskId?: string | null; title?: string | null },
  ): Promise<WorkSession> {
    const sets: string[] = []
    const values: unknown[] = []
    if ('description' in data) {
      sets.push('description = ?')
      values.push(data.description ?? null)
    }
    if ('taskId' in data) {
      sets.push('task_id = ?')
      values.push(data.taskId ?? null)
    }
    if ('title' in data) {
      sets.push('title = ?')
      values.push(data.title ?? null)
    }
    if (sets.length > 0) {
      values.push(id)
      await this.db.execute(`UPDATE sessions SET ${sets.join(', ')} WHERE id = ?`, values)
    }
    return (await this.findById(id))!
  }

  async delete(id: string): Promise<void> {
    await this.db.execute('DELETE FROM sessions WHERE id = ?', [id])
  }

  async deleteAll(): Promise<void> {
    await this.db.execute('DELETE FROM sessions')
  }

  async insertImported(session: {
    id: string
    taskId: string | null
    startedAt: string
    endedAt: string
    source: string
    description: string | null
    title: string | null
  }): Promise<void> {
    await this.db.execute(
      `INSERT OR IGNORE INTO sessions (id, task_id, started_at, ended_at, source, description, title, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        session.id,
        session.taskId,
        session.startedAt,
        session.endedAt,
        session.source,
        session.description,
        session.title,
        nowIso(),
      ],
    )
  }

  async recoverCrashedSessions(appStartTime: string): Promise<number> {
    const result = await this.db.execute(
      "UPDATE sessions SET ended_at = ?, source = 'crash_recovery' WHERE ended_at IS NULL AND started_at < ?",
      [appStartTime, appStartTime],
    )
    return result.rowsAffected
  }
}
