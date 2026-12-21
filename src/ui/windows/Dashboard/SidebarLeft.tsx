import { ChartColumn, Plus, Send, Settings } from 'lucide-react'
import { Calendar } from '../../components/Calendar/Calendar'
import { TaskList } from '../../components/TaskList/TaskList'
import { Task } from '../../../domain/task/Task'
import { CalendarDay } from '../../../domain/calendar/CalendarDay'

interface Props {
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
  onOpenTimesheet: () => void
  onOpenReport: () => void
  onOpenSettings: () => void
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
        {[
          { label: 'Log to Jira', Icon: Send, onClick: props.onOpenTimesheet },
          { label: 'Monthly report', Icon: ChartColumn, onClick: props.onOpenReport },
          { label: 'Settings', Icon: Settings, onClick: props.onOpenSettings },
        ].map(({ label, Icon, onClick }) => (
          <button
            key={label}
            onClick={onClick}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-[10px] text-steel-disabled hover:text-steel-secondary hover:bg-obs-800 transition-colors"
          >
            <Icon size={14} />
            <span className="text-xs">{label}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
