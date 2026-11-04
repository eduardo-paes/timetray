import { SessionRepository } from '../../infrastructure/persistence/SessionRepository'
import { WorkSession, SessionSource } from '../../domain/session/WorkSession'
import { generateId, todayString } from '../../shared/utils'

export class SessionService {
  constructor(private sessionRepo: SessionRepository) {}

  async switchToTask(taskId: string, source: SessionSource = 'tray'): Promise<WorkSession> {
    return this.sessionRepo.switchToTask(taskId, source)
  }

  async resumeSession(sessionId: string): Promise<WorkSession> {
    const session = await this.sessionRepo.findById(sessionId)
    if (!session) throw new Error(`Session ${sessionId} not found`)
    return this.sessionRepo.switchToTask(session.taskId, 'dashboard', session.description)
  }

  async stopTracking(): Promise<void> {
    return this.sessionRepo.endAll()
  }

  async getActiveSession(): Promise<WorkSession | null> {
    return this.sessionRepo.findActive()
  }

  async getTodaySessions(): Promise<WorkSession[]> {
    return this.sessionRepo.findByDate(todayString())
  }

  async getSessionsByDate(dateStr: string): Promise<WorkSession[]> {
    return this.sessionRepo.findByDate(dateStr)
  }

  async updateSession(
    id: string,
    data: { description?: string | null; taskId?: string },
  ): Promise<WorkSession> {
    return this.sessionRepo.update(id, data)
  }

  async resizeSessions(
    changes: Array<{ id: string; startedAt: string; endedAt: string | null }>,
  ): Promise<WorkSession[]> {
    for (const c of changes) {
      if (c.endedAt && new Date(c.endedAt) <= new Date(c.startedAt)) {
        throw new Error(`Session ${c.id} would end before it starts`)
      }
    }
    const updated: WorkSession[] = []
    for (const c of changes) {
      updated.push(await this.sessionRepo.updateTimes(c.id, c.startedAt, c.endedAt))
    }
    return updated
  }

  async deleteSession(id: string): Promise<void> {
    return this.sessionRepo.delete(id)
  }

  async recoverCrashedSessions(appStartTime: string): Promise<number> {
    return this.sessionRepo.recoverCrashedSessions(appStartTime)
  }

  async getSessionsByDateRange(fromDate: string, toDate: string): Promise<WorkSession[]> {
    return this.sessionRepo.findByDateRange(fromDate, toDate)
  }

  async clearAllSessions(): Promise<void> {
    return this.sessionRepo.deleteAll()
  }

  async importSessions(
    rows: Array<{
      taskId: string
      startedAt: string
      endedAt: string
      source: string
      description: string | null
    }>,
  ): Promise<void> {
    for (const row of rows) {
      await this.sessionRepo.insertImported({ id: generateId(), ...row })
    }
  }
}
