import { getDb } from '../../infrastructure/db/database'
import { TaskRepository } from '../../infrastructure/persistence/TaskRepository'
import { SessionRepository } from '../../infrastructure/persistence/SessionRepository'
import { TaskService } from '../../application/services/TaskService'
import { SessionService } from '../../application/services/SessionService'
import { TimesheetService } from '../../application/services/TimesheetService'
import { BalanceService } from '../../application/services/BalanceService'
import { WorklogRepository } from '../../infrastructure/persistence/WorklogRepository'
import { UpdateService } from '../../application/services/UpdateService'
import { AppUpdater } from '../../infrastructure/updater/AppUpdater'
import { ExchangeRateClient } from '../../infrastructure/rates/ExchangeRateClient'
import { SettingsRepository } from '../../infrastructure/persistence/SettingsRepository'
import { JiraClient, tauriTransport } from '../../infrastructure/jira/JiraClient'
import { JiraCache } from '../../infrastructure/jira/JiraCache'
import { nowIso } from '../../shared/utils'

export interface AppServices {
  taskService: TaskService
  sessionService: SessionService
  timesheetService: TimesheetService
  balanceService: BalanceService
  updateService: UpdateService
  jiraClient: JiraClient
}

export async function initializeApp(): Promise<AppServices> {
  const appStartTime = nowIso()

  const db = await getDb()

  const taskRepo = new TaskRepository(db)
  const sessionRepo = new SessionRepository(db)

  const taskService = new TaskService(taskRepo)
  const sessionService = new SessionService(sessionRepo)

  const settingsRepo = new SettingsRepository(db)
  const balanceService = new BalanceService(settingsRepo, new ExchangeRateClient())

  const updateService = new UpdateService(new AppUpdater(), settingsRepo)

  const jiraClient = new JiraClient(tauriTransport, undefined, new JiraCache())
  const timesheetService = new TimesheetService(
    sessionRepo,
    new WorklogRepository(db),
    settingsRepo,
    jiraClient,
  )

  const isUpdateRestart = await updateService.takeUpdateRestart()
  const recovered = isUpdateRestart ? 0 : await sessionService.recoverCrashedSessions(appStartTime)
  if (recovered > 0) {
    console.warn(`[TimeTray] Crash recovery: closed ${recovered} unclosed session(s)`)
  }

  await taskService.seedIfEmpty()

  return {
    taskService,
    sessionService,
    timesheetService,
    balanceService,
    updateService,
    jiraClient,
  }
}
