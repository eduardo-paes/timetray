import { CSSProperties, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MoreHorizontal } from 'lucide-react'
import { Task } from '../../../domain/task/Task'

const MENU_HEIGHT = 110
const itemCls =
  'w-full text-left px-3 py-1.5 text-xs text-steel-secondary hover:bg-obs-700 hover:text-steel-primary'

interface Props {
  tasks: Task[]
  activeTaskId: string | null
  onSwitch: (taskId: string) => void
  onEdit: (task: Task) => void
  onToggle: (task: Task) => void
  onDelete: (task: Task) => void
}

export function TaskList({ tasks, activeTaskId, onSwitch, onEdit, onToggle, onDelete }: Props) {
  return (
    <ul className="space-y-1">
      {tasks.map((task) => (
        <TaskListItem
          key={task.id}
          task={task}
          isActive={task.id === activeTaskId}
          onSwitch={() => onSwitch(task.id)}
          onEdit={() => onEdit(task)}
          onToggle={() => onToggle(task)}
          onDelete={() => onDelete(task)}
        />
      ))}
    </ul>
  )
}

function TaskListItem({
  task,
  isActive,
  onSwitch,
  onEdit,
  onToggle,
  onDelete,
}: {
  task: Task
  isActive: boolean
  onSwitch: () => void
  onEdit: () => void
  onToggle: () => void
  onDelete: () => void
}) {
  const [menuAt, setMenuAt] = useState<CSSProperties | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const showMenu = menuAt !== null

  useEffect(() => {
    if (!showMenu) return
    const close = () => setMenuAt(null)
    function onMouseDown(e: MouseEvent) {
      const target = e.target as Node
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) close()
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKeyDown)
    // The menu is placed once, so it would drift away from its row
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [showMenu])

  function toggleMenu() {
    if (showMenu) return setMenuAt(null)
    const rect = buttonRef.current!.getBoundingClientRect()
    const right = window.innerWidth - rect.right
    // Open upwards near the bottom of the window, where it would not fit
    setMenuAt(
      rect.bottom + MENU_HEIGHT > window.innerHeight
        ? { right, bottom: window.innerHeight - rect.top + 4 }
        : { right, top: rect.bottom + 4 },
    )
  }

  function choose(action: () => void) {
    setMenuAt(null)
    action()
  }

  return (
    <li
      className={`
        task-hover group flex items-center gap-2 px-3 py-2 rounded-[10px]
        select-none
        ${
          task.enabled
            ? isActive
              ? 'bg-copper/10 border border-obs-500/40 border-l-2 border-l-copper text-steel-primary cursor-default'
              : 'hover:bg-obs-800 text-steel-secondary hover:text-steel-primary border border-transparent cursor-pointer'
            : 'opacity-30 text-steel-disabled border border-transparent cursor-not-allowed'
        }
      `}
      onClick={() => task.enabled && !isActive && onSwitch()}
      aria-disabled={!task.enabled || isActive}
      style={{ '--task-color': task.color ?? '#7B8794' } as CSSProperties}
    >
      <span className="task-dot w-2.5 h-2.5 rounded-full shrink-0" />
      <span className="flex-1 text-sm font-medium truncate">{task.name}</span>

      {isActive && <span className="text-[10px] text-copper font-mono animate-pulse"></span>}

      <div
        className={`transition-opacity ${showMenu ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
      >
        <button
          ref={buttonRef}
          aria-label={`Actions for ${task.name}`}
          aria-haspopup="menu"
          aria-expanded={showMenu}
          className="text-steel-disabled hover:text-steel-secondary px-1 py-0.5 rounded-sm flex items-center justify-center"
          onClick={(e) => {
            e.stopPropagation()
            toggleMenu()
          }}
        >
          <MoreHorizontal size={14} />
        </button>
      </div>
      {menuAt &&
        // Outside the list, so neither its scrolling nor the rows below can cover it
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            onClick={(e) => e.stopPropagation()}
            className="ticket-menu fixed z-50 min-w-[130px] py-1 rounded-[10px] border border-obs-500 bg-obs-800 shadow-2xl"
            style={menuAt}
          >
            <button role="menuitem" className={itemCls} onClick={() => choose(onEdit)}>
              Edit
            </button>
            <button role="menuitem" className={itemCls} onClick={() => choose(onToggle)}>
              {task.enabled ? 'Disable' : 'Enable'}
            </button>
            {!isActive && (
              <button
                role="menuitem"
                className="w-full text-left px-3 py-1.5 text-xs text-[#C75A52] hover:bg-obs-700"
                onClick={() => choose(onDelete)}
              >
                Delete
              </button>
            )}
          </div>,
          document.body,
        )}
    </li>
  )
}
