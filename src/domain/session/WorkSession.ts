export type SessionSource = 'tray' | 'hotkey' | 'dashboard' | 'crash_recovery'

export interface WorkSession {
  id: string
  taskId: string | null
  startedAt: string
  endedAt: string | null
  source: SessionSource
  createdAt: string
  description: string | null
  title: string | null
}

export interface WorkSessionRow {
  id: string
  task_id: string | null
  started_at: string
  ended_at: string | null
  source: string
  created_at: string
  description: string | null
  title: string | null
}

export function rowToSession(row: WorkSessionRow): WorkSession {
  return {
    id: row.id,
    taskId: row.task_id,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    source: row.source as SessionSource,
    createdAt: row.created_at,
    description: row.description ?? null,
    title: row.title ?? null,
  }
}

export function elapsedSeconds(session: WorkSession): number {
  const start = new Date(session.startedAt).getTime()
  const end = session.endedAt ? new Date(session.endedAt).getTime() : Date.now()
  return Math.floor((end - start) / 1000)
}

// Title-first display rule: title wins over task name. Both → "Title — TaskName".
// Title only → "Title". Task only → "TaskName". Neither → "Untitled".
export interface SessionLabel {
  primary: string
  secondary: string | null
  color: string | null
}

export function sessionLabel(
  session: WorkSession,
  task: { name: string; color: string | null } | undefined,
): SessionLabel {
  if (session.title) {
    return { primary: session.title, secondary: task?.name ?? null, color: task?.color ?? null }
  }
  if (task) return { primary: task.name, secondary: null, color: task.color }
  return { primary: 'Untitled', secondary: null, color: null }
}
