import { useState } from 'react'
import { DayRibbon as Ribbon } from '../../../domain/summary/DayRibbon'
import { elapsedSeconds } from '../../../domain/session/WorkSession'
import { Task } from '../../../domain/task/Task'
import { formatHours } from '../../../shared/duration'
import { formatTime } from '../../../shared/utils'

const MAX_LABELS = 10

interface Props {
  ribbon: Ribbon
  tasks: Task[]
  selectedSessionId: string | null
  onSelectSession: (id: string) => void
}

export function DayRibbon({ ribbon, tasks, selectedSessionId, onSelectSession }: Props) {
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const { fromHour, toHour, blocks, now } = ribbon
  const span = toHour - fromHour
  const labelEvery = Math.ceil(span / MAX_LABELS)
  const hours = Array.from({ length: span + 1 }, (_, i) => i)
  const taskOf = (id: string) => tasks.find((t) => t.id === id)
  const hovered = blocks.find((b) => b.session.id === hoveredId)

  return (
    <div className="@container relative pb-6">
      <div className="relative h-14 rounded-[8px] bg-obs-950 border border-obs-500 overflow-hidden">
        {hours.slice(1, -1).map((i) => (
          <span
            key={i}
            className="absolute inset-y-0 w-px bg-obs-500"
            style={{ left: `${(i / span) * 100}%` }}
          />
        ))}
        {blocks.map(({ session, left, width }) => {
          const task = taskOf(session.taskId)
          const isDimmed = hoveredId !== null && hoveredId !== session.id
          return (
            <button
              key={session.id}
              onClick={() => onSelectSession(session.id)}
              onMouseEnter={() => setHoveredId(session.id)}
              onMouseLeave={() => setHoveredId(null)}
              onFocus={() => setHoveredId(session.id)}
              onBlur={() => setHoveredId(null)}
              aria-label={`${task?.name ?? 'Unknown'}, ${formatTime(session.startedAt)}, ${formatHours(elapsedSeconds(session))}`}
              className={`absolute inset-y-1.5 min-w-[3px] rounded-[4px] border-r border-obs-950 outline-hidden transition-opacity ${
                isDimmed ? 'opacity-40' : ''
              } ${selectedSessionId === session.id ? 'ring-2 ring-steel-primary' : ''}`}
              style={{
                left: `${left}%`,
                width: `${width}%`,
                backgroundColor: task?.color ?? '#7B8794',
              }}
            />
          )
        })}
        {now !== null && (
          <span
            className="absolute inset-y-0 w-0.5 -ml-px bg-steel-primary pointer-events-none"
            style={{ left: `${now}%` }}
          />
        )}
      </div>

      {hours
        .filter((i) => i % labelEvery === 0)
        .map((i, n) => (
          <span
            key={i}
            className={`absolute bottom-0 text-[11px] tabular-nums text-steel-muted ${n % 2 === 1 ? 'hidden @lg:block' : ''} ${
              i === 0 ? '' : i === span ? '-translate-x-full' : '-translate-x-1/2'
            }`}
            style={{ left: `${(i / span) * 100}%` }}
          >
            {String(fromHour + i).padStart(2, '0')}:00
          </span>
        ))}

      {hovered && (
        <div
          className="absolute bottom-full mb-1.5 -translate-x-1/2 max-w-64 px-3 py-2 rounded-[8px] bg-obs-600 border border-steel-disabled/50 text-xs pointer-events-none z-10"
          style={{
            left: `clamp(8rem, ${hovered.left + hovered.width / 2}%, 100% - 8rem)`,
          }}
        >
          <div className="font-medium text-steel-primary truncate">
            {taskOf(hovered.session.taskId)?.name ?? 'Unknown'}
          </div>
          <div className="text-steel-secondary tabular-nums whitespace-nowrap">
            {formatTime(hovered.session.startedAt)} –{' '}
            {hovered.session.endedAt ? formatTime(hovered.session.endedAt) : 'now'} ·{' '}
            {formatHours(elapsedSeconds(hovered.session))}
          </div>
          {hovered.session.description && (
            <div className="text-steel-secondary truncate">{hovered.session.description}</div>
          )}
        </div>
      )}
    </div>
  )
}
