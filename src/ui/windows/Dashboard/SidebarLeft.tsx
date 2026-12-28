import {
  ChartColumn,
  Download,
  House,
  LayoutDashboard,
  Plus,
  Send,
  Settings,
  Wallet,
} from 'lucide-react'
import { Calendar } from '../../components/Calendar/Calendar'
import { TaskList } from '../../components/TaskList/TaskList'
import { Task } from '../../../domain/task/Task'
import { CalendarDay } from '../../../domain/calendar/CalendarDay'

export type View = 'home' | 'dashboard' | 'balance' | 'timesheet' | 'report' | 'settings'

const NAV_ITEMS: Array<{ view: View; label: string; Icon: typeof House }> = [
  { view: 'home', label: 'Home', Icon: House },
  { view: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { view: 'balance', label: 'Balance', Icon: Wallet },
  { view: 'timesheet', label: 'Log to Jira', Icon: Send },
  { view: 'report', label: 'Monthly report', Icon: ChartColumn },
  { view: 'settings', label: 'Settings', Icon: Settings },
]

interface Props {
  view: View
  tasks: Task[]
  activeTaskId: string | null
  selectedDate: string
  viewedMonth: { year: number; month: number }
  calendarDays: CalendarDay[]
  onSelectDate: (date: string) => void
  onPrevMonth: () => void
  onNextMonth: () => void
  onSwitchTask: (taskId: string) => void
  onEditTask: (task: Task) => void
  onToggleTask: (task: Task) => void
  onDeleteTask: (task: Task) => void
  onNewTask: () => void
  onNavigate: (view: View) => void
  updateVersion: string | null
  onShowUpdate: () => void
}

export function SidebarLeft(props: Props) {
  return (
    <div className="flex flex-col h-full p-4 gap-5 overflow-hidden">
      <Calendar
        year={props.viewedMonth.year}
        month={props.viewedMonth.month}
        days={props.calendarDays}
        selectedDate={props.selectedDate}
        onSelectDate={props.onSelectDate}
        onPrevMonth={props.onPrevMonth}
        onNextMonth={props.onNextMonth}
      />

      <div className="h-px bg-obs-400 flex-shrink-0" />

      <div className="flex items-center justify-between flex-shrink-0">
        <span className="text-[10px] text-steel-disabled uppercase tracking-widest font-medium">
          Tasks
        </span>
        <button
          onClick={props.onNewTask}
          className="flex items-center gap-1 text-[11px] bg-copper hover:bg-copper-bright text-obs-950 font-medium px-2 py-0.5 rounded transition-colors"
        >
          <Plus size={10} strokeWidth={2.5} />
          New
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        <TaskList
          tasks={props.tasks}
          activeTaskId={props.activeTaskId}
          onSwitch={props.onSwitchTask}
          onEdit={props.onEditTask}
          onToggle={props.onToggleTask}
          onDelete={props.onDeleteTask}
        />
      </div>

      <div className="flex-shrink-0 pt-2 border-t border-obs-500/40">
        {props.updateVersion && (
          <button
            onClick={props.onShowUpdate}
            className="w-full flex items-center gap-2 px-3 py-1.5 mb-1 rounded-[10px] border border-copper/40 bg-copper/10 text-copper-bright hover:bg-copper/20 transition-colors"
          >
            <Download size={14} />
            <span className="text-xs">Update to {props.updateVersion}</span>
          </button>
        )}
        {NAV_ITEMS.map(({ view, label, Icon }) => (
          <button
            key={view}
            onClick={() => props.onNavigate(view)}
            aria-current={view === props.view ? 'page' : undefined}
            className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-[10px] transition-colors ${
              view === props.view
                ? 'text-copper-bright bg-copper/10'
                : 'text-steel-disabled hover:text-steel-secondary hover:bg-obs-800'
            }`}
          >
            <Icon size={14} />
            <span className="text-xs">{label}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
