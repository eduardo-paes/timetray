import { useState } from 'react'
import { PeriodSummary } from '../../../domain/summary/PeriodSummary'
import { formatHours } from '../../../shared/duration'
import { formatDay } from './formatDay'

const HOUR = 3600
const MAX_LABELS = 10

interface Props {
  days: PeriodSummary['days']
  onOpenDay: (date: string) => void
}

/** Gridline spacing that gives the axis at most 5 round steps. */
function gridStep(maxSeconds: number): number {
  const hours = [1, 2, 4, 8, 12, 24].find((h) => maxSeconds <= 5 * h * HOUR) ?? 48
  return hours * HOUR
}

export function DailyChart({ days, onOpenDay }: Props) {
  const [hovered, setHovered] = useState<number | null>(null)
  const max = Math.max(...days.map((d) => d.seconds))
  const step = gridStep(max)
  const top = Math.ceil(max / step) * step
  const labelEvery = Math.ceil(days.length / MAX_LABELS)
  const lines = Array.from({ length: top / step + 1 }, (_, i) => i * step)

  return (
    <div className="pl-9 pt-8 pb-6">
      <div className="relative h-40">
        {lines.map((seconds) => (
          <div
            key={seconds}
            className="absolute inset-x-0 border-t border-obs-500"
            style={{ bottom: `${(seconds / top) * 100}%` }}
          >
            <span className="absolute right-full mr-2 -translate-y-1/2 text-[10px] text-steel-muted tabular-nums">
              {seconds / HOUR}h
            </span>
          </div>
        ))}
        <div className="absolute inset-0 flex">
          {days.map(({ date, seconds }, i) => (
            <button
              key={date}
              onClick={() => onOpenDay(date)}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered(i)}
              onBlur={() => setHovered(null)}
              aria-label={`${formatDay(date)}: ${formatHours(seconds)}`}
              className="relative flex-1 h-full px-px flex items-end justify-center outline-hidden"
            >
              <span
                className={`w-full max-w-6 rounded-t transition-colors ${
                  hovered === i ? 'bg-copper-bright' : 'bg-copper'
                }`}
                style={{ height: `${(seconds / top) * 100}%` }}
              />
              {i % labelEvery === 0 && (
                <span className="absolute top-full mt-2 text-[10px] text-steel-muted whitespace-nowrap">
                  {new Date(`${date}T12:00:00`).toLocaleDateString('en-US', {
                    day: 'numeric',
                    month: 'short',
                  })}
                </span>
              )}
            </button>
          ))}
        </div>
        {hovered !== null && days[hovered] && (
          <div
            className="absolute bottom-full mb-1 -translate-x-1/2 px-2 py-1 rounded-sm bg-obs-600 text-xs text-steel-primary whitespace-nowrap pointer-events-none"
            style={{ left: `clamp(4rem, ${((hovered + 0.5) / days.length) * 100}%, 100% - 4rem)` }}
          >
            <b>{formatHours(days[hovered].seconds)}</b>{' '}
            <span className="text-steel-secondary">{formatDay(days[hovered].date)}</span>
          </div>
        )}
      </div>
    </div>
  )
}
