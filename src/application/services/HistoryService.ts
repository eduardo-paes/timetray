import { SessionRepository } from '../../infrastructure/persistence/SessionRepository'
import { CalendarDay, TaskSlice } from '../../domain/calendar/CalendarDay'
import { DaySummary } from '../../domain/summary/DaySummary'
import { Task } from '../../domain/task/Task'
import { WorkSession, elapsedSeconds, sessionLabel } from '../../domain/session/WorkSession'

interface Bucket {
  name: string
  color: string | null
  seconds: number
}

// Group sessions by (taskId, title). Each bucket carries the title-first display
// label derived from sessionLabel(). Used by both day summary and month calendar.
function aggregateByLabel(
  sessions: WorkSession[],
  taskMap: Map<string, Task>,
): { buckets: Map<string, Bucket>; totalSeconds: number } {
  const buckets = new Map<string, Bucket>()
  let totalSeconds = 0

  for (const s of sessions) {
    const secs = elapsedSeconds(s)
    totalSeconds += secs

    const key = `${s.taskId ?? ''}\0${s.title ?? ''}`
    const existing = buckets.get(key)
    if (existing) {
      existing.seconds += secs
      continue
    }

    const { primary, secondary, color } = sessionLabel(s, s.taskId ? taskMap.get(s.taskId) : undefined)
    buckets.set(key, {
      name: secondary ? `${primary} — ${secondary}` : primary,
      color,
      seconds: secs,
    })
  }

  return { buckets, totalSeconds }
}

export class HistoryService {
  constructor(private sessionRepo: SessionRepository) {}

  async getDaySessions(dateStr: string): Promise<WorkSession[]> {
    return this.sessionRepo.findByDate(dateStr)
  }

  async getDaySummary(dateStr: string, tasks: Task[]): Promise<DaySummary> {
    const sessions = await this.sessionRepo.findByDate(dateStr)
    const taskMap = new Map(tasks.map((t) => [t.id, t]))
    const { buckets, totalSeconds } = aggregateByLabel(sessions, taskMap)

    const taskBreakdown = Array.from(buckets.entries())
      .map(([id, b]) => ({
        task: { id, name: b.name, color: b.color },
        seconds: b.seconds,
        percentage: totalSeconds > 0 ? Math.round((b.seconds / totalSeconds) * 100) : 0,
      }))
      .sort((a, b) => b.seconds - a.seconds)

    return {
      date: dateStr,
      totalSeconds,
      taskBreakdown,
      sessionCount: sessions.length,
      longestStreak: this.computeLongestStreak(sessions),
    }
  }

  async getMonthCalendar(year: number, month: number, tasks: Task[]): Promise<CalendarDay[]> {
    const fromDate = `${year}-${String(month).padStart(2, '0')}-01`
    const lastDay = new Date(year, month, 0).getDate()
    const toDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`

    const sessions = await this.sessionRepo.findByDateRange(fromDate, toDate)
    const taskMap = new Map(tasks.map((t) => [t.id, t]))

    const byDate = new Map<string, WorkSession[]>()
    for (const s of sessions) {
      const d = s.startedAt.slice(0, 10)
      if (!byDate.has(d)) byDate.set(d, [])
      byDate.get(d)!.push(s)
    }

    const days: CalendarDay[] = []
    for (let d = 1; d <= lastDay; d++) {
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      const { buckets, totalSeconds } = aggregateByLabel(byDate.get(dateStr) ?? [], taskMap)

      const taskBreakdown: TaskSlice[] = Array.from(buckets.entries()).map(([key, b]) => ({
        taskId: key,
        taskName: b.name,
        color: b.color,
        seconds: b.seconds,
      }))

      days.push({ date: dateStr, totalSeconds, taskBreakdown, hasActivity: totalSeconds > 0 })
    }
    return days
  }

  private computeLongestStreak(sessions: WorkSession[]): number {
    let longest = 0
    for (const s of sessions) {
      const secs = elapsedSeconds(s)
      if (secs > longest) longest = secs
    }
    return longest
  }
}
