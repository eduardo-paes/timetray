import { useEffect, useMemo, useRef, useState } from 'react'
import { Play } from 'lucide-react'
import { SettingsPanel } from '../../components/Settings/SettingsPanel'
import { TimesheetPanel } from '../../components/Jira/TimesheetPanel'
import { DashboardPanel } from '../../components/Dashboard/DashboardPanel'
import { BalancePanel } from '../../components/Balance/BalancePanel'
import { ReportPanel } from '../../components/Jira/ReportPanel'
import { useAppStore } from '../../../app/store/appStore'
import { useServices } from '../../../app/providers/AppProvider'
import { SidebarLeft, View } from './SidebarLeft'
import { SidebarRight } from './SidebarRight'
import { TaskForm } from '../../components/TaskForm/TaskForm'
import { UpdateDialog } from '../../components/Update/UpdateDialog'
import { useUpdateCheck } from '../../hooks/useUpdateCheck'
import { useTimer } from '../../hooks/useTimer'
import { formatDuration, todayString } from '../../../shared/utils'
import { Task } from '../../../domain/task/Task'
import { HistoryService } from '../../../application/services/HistoryService'
import { DayOverview } from '../../components/DayOverview/DayOverview'
import { SessionRepository } from '../../../infrastructure/persistence/SessionRepository'
import { getDb } from '../../../infrastructure/db/database'
import { buildDaySummary } from '../../../domain/summary/DaySummary'

export function DashboardLayout() {
  const store = useAppStore()
  const { taskService, sessionService } = useServices()
  const elapsed = useTimer()
  useUpdateCheck()
  const [isUpdateOpen, setIsUpdateOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | 'new' | null>(null)
  const [view, setView] = useState<View>('home')

  const dayLoadSeq = useRef(0)

  const activeTask = store.tasks.find((t) => t.id === store.activeSession?.taskId)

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

  async function handleStopTracking() {
    await sessionService.stopTracking()
    store.setActiveSession(null)
  }

  async function handleCreateTask(data: { name: string; color: string }) {
    const task = await taskService.createTask(data)
    store.upsertTask(task)
    setEditingTask(null)
  }

  async function handleUpdateTask(id: string, data: { name: string; color: string }) {
    const task = await taskService.updateTask(id, data)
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
    if (store.activeSession?.id === id) {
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

  function openDay(date: string) {
    const [year, month] = date.split('-').map(Number)
    store.setSelectedDate(date)
    store.setViewedMonth(year, month)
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
      <aside className="w-64 border-r border-obs-500/60 flex flex-col flex-shrink-0">
        <SidebarLeft
          tasks={store.tasks}
          activeTaskId={store.activeSession?.taskId ?? null}
          selectedDate={store.selectedDate}
          viewedMonth={store.viewedMonth}
          calendarDays={store.calendarDays}
          onSelectDate={
            view === 'dashboard' || view === 'balance' ? openDay : store.setSelectedDate
          }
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

      {view === 'dashboard' && (
        <DashboardPanel onOpenDay={openDay} onClose={() => setView('home')} />
      )}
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
          key={store.selectedDate}
          date={store.selectedDate}
          onSelectDate={store.setSelectedDate}
          onOpenSettings={() => setView('settings')}
          onClose={() => setView('home')}
        />
      )}
      {view === 'report' && (
        <ReportPanel
          initialMonth={store.viewedMonth}
          onOpenSettings={() => setView('settings')}
          onClose={() => setView('home')}
        />
      )}
      {view === 'home' && (
        <>
          {/* Main area */}
          <main className="flex-1 flex flex-col overflow-hidden">
            {/* Header */}
            <header className="flex items-center justify-between px-8 py-5 border-b border-obs-500/60 flex-shrink-0">
              <div>
                <div className="text-[10px] text-steel-disabled uppercase tracking-widest mb-1">
                  Now Tracking
                </div>
                {activeTask ? (
                  <div
                    className="text-lg font-semibold"
                    style={{ color: activeTask.color ?? '#C87A2B' }}
                  >
                    {activeTask.name}
                  </div>
                ) : (
                  <div className="text-lg font-semibold text-steel-disabled">Nothing tracked</div>
                )}
              </div>

              <div className="flex items-center gap-4">
                {store.activeSession && (
                  <>
                    <div className="text-5xl font-mono font-bold tabular-nums text-steel-primary tracking-tight">
                      {formatDuration(elapsed)}
                    </div>
                    <button
                      onClick={handleStopTracking}
                      className="px-3 py-1.5 text-xs border border-obs-500 text-steel-muted hover:text-steel-primary hover:border-copper rounded-[10px] transition-colors"
                    >
                      Stop
                    </button>
                  </>
                )}
              </div>
            </header>

            {/* Task switch buttons */}
            <div className="px-8 py-4 flex gap-2 flex-wrap border-b border-obs-500/40 flex-shrink-0">
              {store.tasks
                .filter((t) => t.enabled)
                .map((task) => {
                  const isActive = task.id === store.activeSession?.taskId
                  return (
                    <button
                      key={task.id}
                      onClick={() => !isActive && handleSwitchTask(task.id)}
                      disabled={isActive}
                      className={`
                      flex items-center gap-2 px-3 py-1.5 rounded-[10px] text-sm transition-colors
                      ${
                        isActive
                          ? 'bg-copper/10 border border-copper/50 text-copper-bright cursor-default'
                          : 'bg-obs-800 border border-obs-500 text-steel-secondary hover:bg-obs-700 hover:border-obs-500 cursor-pointer'
                      }
                    `}
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: task.color ?? '#7B8794' }}
                      />
                      {task.name}
                      {isActive && (
                        <Play
                          size={10}
                          className="text-copper animate-pulse fill-current stroke-0"
                        />
                      )}
                    </button>
                  )
                })}
            </div>

            <DayOverview summary={daySummary} sessions={store.daySessions} />
          </main>

          {/* Right sidebar */}
          <aside className="w-64 border-l border-obs-500/60 flex flex-col flex-shrink-0">
            <SidebarRight
              daySessions={store.daySessions}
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

      {/* Task form modal */}
      {editingTask && (
        <div
          className="fixed inset-0 bg-obs-950/80 flex items-center justify-center z-50 p-4"
          onClick={(e) => e.target === e.currentTarget && setEditingTask(null)}
        >
          <div className="w-96">
            <TaskForm
              initial={editingTask === 'new' ? undefined : editingTask}
              onSave={async (data) => {
                if (editingTask === 'new') await handleCreateTask(data)
                else await handleUpdateTask(editingTask.id, data)
              }}
              onCancel={() => setEditingTask(null)}
            />
          </div>
        </div>
      )}
    </div>
  )
}
