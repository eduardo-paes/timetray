import { WorkSession, elapsedSeconds } from '../session/WorkSession'
import { Task } from '../task/Task'

export interface TaskBreakdownItem {
  task: { id: string; name: string; color: string | null }
  seconds: number
  percentage: number
}

export interface DaySummary {
  date: string
  totalSeconds: number
  taskBreakdown: TaskBreakdownItem[]
  sessionCount: number
  longestStreak: number
}

export function buildDaySummary(date: string, sessions: WorkSession[], tasks: Task[]): DaySummary {
  const taskMap = new Map(tasks.map((t) => [t.id, t]))
  const byTask = new Map<string, number>()
  let totalSeconds = 0
  let longestStreak = 0

  for (const s of sessions) {
    const secs = elapsedSeconds(s)
    totalSeconds += secs
    if (secs > longestStreak) longestStreak = secs
    byTask.set(s.taskId, (byTask.get(s.taskId) ?? 0) + secs)
  }

  const taskBreakdown = Array.from(byTask.entries())
    .map(([taskId, seconds]) => {
      const task = taskMap.get(taskId)
      return {
        task: task
          ? { id: task.id, name: task.name, color: task.color }
          : { id: taskId, name: 'Unknown', color: null },
        seconds,
        percentage: totalSeconds > 0 ? Math.round((seconds / totalSeconds) * 100) : 0,
      }
    })
    .sort((a, b) => b.seconds - a.seconds)

  return {
    date,
    totalSeconds,
    taskBreakdown,
    sessionCount: sessions.length,
    longestStreak,
  }
}
