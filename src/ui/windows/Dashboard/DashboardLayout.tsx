import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SettingsPanel } from '../../components/Settings/SettingsPanel'
import { TimesheetKind, TimesheetPanel } from '../../components/Timesheet/TimesheetPanel'
import { BalancePanel } from '../../components/Balance/BalancePanel'
import { useAppStore } from '../../../app/store/appStore'
import { useServices } from '../../../app/providers/AppProvider'
import { SidebarLeft, View } from './SidebarLeft'
import { SidebarRight } from './SidebarRight'
import { TaskData, TaskForm } from '../../components/TaskForm/TaskForm'
import { TaskRule } from '../../../domain/timesheet/Timesheet'
import { notifyRulesChanged } from '../../hooks/useTimesheetRules'
import { UpdateDialog } from '../../components/Update/UpdateDialog'
import { useUpdateCheck } from '../../hooks/useUpdateCheck'
import { useTimer } from '../../hooks/useTimer'
import { todayString } from '../../../shared/utils'
import { Task } from '../../../domain/task/Task'
import { HistoryService } from '../../../application/services/HistoryService'
import { Tracker } from '../../components/Home/Tracker'
import { DayOverview } from '../../components/DayOverview/DayOverview'
import { SessionRepository } from '../../../infrastructure/persistence/SessionRepository'
import { getDb } from '../../../infrastructure/db/database'
import { buildDaySummary } from '../../../domain/summary/DaySummary'

export function DashboardLayout() {
  const store = useAppStore()
  const { taskService, sessionService, timesheetService } = useServices()
  const elapsed = useTimer()
  useUpdateCheck()
  const [isUpdateOpen, setIsUpdateOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | 'new' | null>(null)
  const closeTaskForm = useCallback(() => setEditingTask(null), [])
  const [view, setView] = useState<View>('home')
  const [timesheetKind, setTimesheetKind] = useState<TimesheetKind>('week')
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null)

  const dayLoadSeq = useRef(0)

  // Derived from daySessions so any session mutation recomputes it; `elapsed` keeps the
  // active session's share ticking in sync with the sidebar.
  const daySummary = useMemo(
    () => buildDaySummary(store.selectedDate, store.daySessions, store.tasks),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store.selectedDate, store.daySessions, store.tasks, elapsed],
  )

  async function loadDayData(dateStr: string) {
    const seq = ++dayLoadSeq.current
    const db = await getDb()
    const historyService = new HistoryService(new SessionRepository(db))
    const sessions = await historyService.getDaySessions(dateStr)
    // Drop stale responses when the user switches days faster than the query resolves
    if (seq !== dayLoadSeq.current) return
    store.setDaySessions(sessions)
  }

  async function loadCalendar(year: number, month: number) {
    const db = await getDb()
    const sessionRepo = new SessionRepository(db)
    const historyService = new HistoryService(sessionRepo)
    const days = await historyService.getMonthCalendar(year, month, store.tasks)
    store.setCalendarDays(days)
  }

  useEffect(() => {
    if (!store.isReady) return
    loadDayData(store.selectedDate)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.selectedDate, store.isReady])

  useEffect(() => {
    if (!store.isReady) return
    loadCalendar(store.viewedMonth.year, store.viewedMonth.month)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.viewedMonth.year, store.viewedMonth.month, store.isReady])

  async function refreshSessions() {
    const { year, month } = store.viewedMonth
    await Promise.all([loadDayData(store.selectedDate), loadCalendar(year, month)])
  }

  // Reload today when active session changes (new session started)
  useEffect(() => {
    if (!store.isReady) return
    const today = todayString()
    if (store.selectedDate === today) {
      loadDayData(today)
    }
    loadCalendar(store.viewedMonth.year, store.viewedMonth.month)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.activeSession?.id])

  async function handleSwitchTask(taskId: string) {
    const session = await sessionService.switchToTask(taskId, 'dashboard')
    store.setActiveSession(session)
  }

  async function handleNewSession() {
    const taskId = store.activeSession?.taskId
    if (!taskId) return
    const session = await sessionService.switchToTask(taskId, 'dashboard')
    store.setActiveSession(session)
    // The sessions list opens its dialog once the new session is loaded
    setSelectedSessionId(session.id)
  }

  async function handleStopTracking() {
    await sessionService.stopTracking()
    store.setActiveSession(null)
  }

  async function handleSaveTask(data: TaskData, rule: TaskRule, generalKey?: string) {
    const task =
      editingTask === 'new' || !editingTask
        ? await taskService.createTask(data)
        : await taskService.updateTask(editingTask.id, data)
    if (generalKey !== undefined) await timesheetService.setGeneralKey(generalKey, store.tasks)
    await timesheetService.setTaskRule(task.id, rule, store.tasks)
    notifyRulesChanged()
    store.upsertTask(task)
    setEditingTask(null)
  }

  async function handleToggleTask(task: Task) {
    const updated = await taskService.toggleTask(task.id, !task.enabled)
    store.upsertTask(updated)
  }

  async function handleDeleteTask(task: Task) {
    if (task.id === store.activeSession?.taskId) return
    await taskService.deleteTask(task.id)
    store.removeTask(task.id)
  }

  async function handleUpdateSession(
    id: string,
    data: { description?: string | null; taskId?: string },
  ) {
    const updated = await sessionService.updateSession(id, data)
    // Leaving the note field by switching tasks saves it while the active session changes
    if (useAppStore.getState().activeSession?.id === id) {
      store.setActiveSession(updated)
    }
    await refreshSessions()
  }

  async function handleDeleteSession(id: string) {
    await sessionService.deleteSession(id)
    if (store.activeSession?.id === id) store.setActiveSession(null)
    await refreshSessions()
  }

  async function handleResizeSessions(
    changes: Array<{ id: string; startedAt: string; endedAt: string | null }>,
  ) {
    const updated = await sessionService.resizeSessions(changes)
    const active = updated.find((s) => s.id === store.activeSession?.id)
    if (active) store.setActiveSession(active)
    await refreshSessions()
  }

  async function handleResumeSession(id: string) {
    const session = await sessionService.resumeSession(id)
    store.setActiveSession(session)
  }

  function handleNavigate(next: View) {
    if (next === 'home') {
      const today = todayString()
      const [year, month] = today.split('-').map(Number)
      store.setSelectedDate(today)
      store.setViewedMonth(year, month)
    }
    setView(next)
  }

  function selectDate(date: string) {
    const [year, month] = date.split('-').map(Number)
    store.setSelectedDate(date)
    store.setViewedMonth(year, month)
  }

  function openDay(date: string) {
    selectDate(date)
    setView('home')
  }

  function handlePrevMonth() {
    const { year, month } = store.viewedMonth
    if (month === 1) store.setViewedMonth(year - 1, 12)
    else store.setViewedMonth(year, month - 1)
  }

  function handleNextMonth() {
    const { year, month } = store.viewedMonth
    if (month === 12) store.setViewedMonth(year + 1, 1)
    else store.setViewedMonth(year, month + 1)
  }

  return (
    <div className="flex h-screen bg-obs-950 text-steel-primary overflow-hidden">
      {/* Left sidebar */}
      <aside className="w-64 border-r border-obs-500/60 flex flex-col shrink-0">
        <SidebarLeft
          tasks={store.tasks}
          activeTaskId={store.activeSession?.taskId ?? null}
          selectedDate={store.selectedDate}
          viewedMonth={store.viewedMonth}
          calendarDays={store.calendarDays}
          onSelectDate={view === 'balance' ? openDay : store.setSelectedDate}
          onPrevMonth={handlePrevMonth}
          onNextMonth={handleNextMonth}
          onSwitchTask={handleSwitchTask}
          onEditTask={(task) => setEditingTask(task)}
          onToggleTask={handleToggleTask}
          onDeleteTask={handleDeleteTask}
          onNewTask={() => setEditingTask('new')}
          view={view}
          onNavigate={handleNavigate}
          updateVersion={store.availableUpdate?.version ?? null}
          onShowUpdate={() => setIsUpdateOpen(true)}
        />
      </aside>

      {view === 'balance' && (
        <BalancePanel
          onOpenDay={openDay}
          onOpenSettings={() => setView('settings')}
          onClose={() => setView('home')}
        />
      )}
      {view === 'settings' && (
        <SettingsPanel
          onClose={() => setView('home')}
          onSessionsChanged={refreshSessions}
          onShowUpdate={() => setIsUpdateOpen(true)}
        />
      )}
      {view === 'timesheet' && (
        <TimesheetPanel
          kind={timesheetKind}
          date={store.selectedDate}
          onChangeKind={setTimesheetKind}
          onSelectDate={selectDate}
          onOpenSessions={openDay}
          onOpenSettings={() => setView('settings')}
          onClose={() => setView('home')}
        />
      )}
      {view === 'home' && (
        <>
          {/* Main area */}
          <main className="flex-1 flex flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <Tracker
                tasks={store.tasks}
                activeSession={store.activeSession}
                elapsed={elapsed}
                lastSession={
                  store.selectedDate === todayString()
                    ? (store.daySessions[store.daySessions.length - 1] ?? null)
                    : null
                }
                onStop={handleStopTracking}
                onResume={handleResumeSession}
                onChangeNote={(id, description) => handleUpdateSession(id, { description })}
                onEditSession={setSelectedSessionId}
                onNewSession={handleNewSession}
              />
              <DayOverview
                summary={daySummary}
                sessions={store.daySessions}
                tasks={store.tasks}
                selectedSessionId={selectedSessionId}
                onSelectSession={setSelectedSessionId}
                onSelectDate={openDay}
              />
            </div>
          </main>

          {/* Right sidebar */}
          <aside className="w-64 xl:w-72 border-l border-obs-500/60 flex flex-col shrink-0">
            <SidebarRight
              daySessions={store.daySessions}
              selectedSessionId={selectedSessionId}
              onSelectSession={setSelectedSessionId}
              tasks={store.tasks}
              onUpdateSession={handleUpdateSession}
              onDeleteSession={handleDeleteSession}
              onResumeSession={handleResumeSession}
              onResizeSessions={handleResizeSessions}
            />
          </aside>
        </>
      )}

      {isUpdateOpen && store.availableUpdate && (
        <UpdateDialog update={store.availableUpdate} onClose={() => setIsUpdateOpen(false)} />
      )}

      {editingTask && (
        <TaskForm
          initial={editingTask === 'new' ? undefined : editingTask}
          onSave={handleSaveTask}
          onCancel={closeTaskForm}
        />
      )}
    </div>
  )
}
