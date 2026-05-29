import { WorkSession, elapsedSeconds } from '../../../domain/session/WorkSession'

export interface SessionGroup {
  label: string
  totalSeconds: number
  count: number
}

export function groupByDescription(sessions: WorkSession[]): SessionGroup[] {
  const named = new Map<string, { label: string; totalSeconds: number; count: number }>()
  let unnamedSeconds = 0
  let unnamedCount = 0

  for (const s of sessions) {
    if (!s.endedAt) continue
    const dur = elapsedSeconds(s)
    if (s.description?.trim()) {
      const label = s.description.trim()
      const key = label.toLowerCase()
      const prev = named.get(key) ?? { label, totalSeconds: 0, count: 0 }
      named.set(key, { label: prev.label, totalSeconds: prev.totalSeconds + dur, count: prev.count + 1 })
    } else {
      unnamedSeconds += dur
      unnamedCount++
    }
  }

  const groups: SessionGroup[] = [...named.values()].sort((a, b) => b.totalSeconds - a.totalSeconds)

  if (unnamedCount > 0) {
    groups.push({ label: '(no description)', totalSeconds: unnamedSeconds, count: unnamedCount })
  }

  return groups
}
