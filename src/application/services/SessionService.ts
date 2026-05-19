import { SessionRepository } from '../../infrastructure/persistence/SessionRepository'
import { WorkSession, SessionSource } from '../../domain/session/WorkSession'
import { generateId, todayString } from '../../shared/utils'

export class SessionService {
  constructor(private sessionRepo: SessionRepository) {}

  async switchToTask(taskId: string, source: SessionSource = 'tray'): Promise<WorkSession> {
    return this.sessionRepo.switchToTask(taskId, source)
  }

  async startSession(
    opts: { title: string | null; taskId?: string | null },
    source: SessionSource = 'dashboard',
  ): Promise<WorkSession> {
    return this.sessionRepo.startSession(opts, source)
  }

  async stopTracking(): Promise<void> {
    this.sessionRepo.endAll()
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
    data: { description?: string | null; taskId?: string | null; title?: string | null },
  ): Promise<WorkSession> {
    return this.sessionRepo.update(id, data)
  }

  async deleteSession(id: string): Promise<void> {
    return this.sessionRepo.delete(id)
  }

  async resumeSession(id: string): Promise<WorkSession> {
    return this.sessionRepo.resume(id)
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
      taskId: string | null
      startedAt: string
      endedAt: string
      source: string
      description: string | null
      title: string | null
    }>,
  ): Promise<void> {
    for (const row of rows) {
      await this.sessionRepo.insertImported({ id: generateId(), ...row })
    }
  }
}
