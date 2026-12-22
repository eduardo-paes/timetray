import { formatHours } from '../../../shared/duration'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function HoursHeatmap({ hours }: { hours: number[][] }) {
  const max = Math.max(...hours.flat())
  const clock = (h: number) => `${String(h).padStart(2, '0')}:00`

  return (
    <div>
      <div className="grid grid-cols-[2.25rem_repeat(24,minmax(0,1fr))] gap-0.5 text-[10px] text-steel-muted">
        {hours.map((row, day) => [
          <span key={day} className="self-center">
            {WEEKDAYS[day]}
          </span>,
          ...row.map((seconds, h) => (
            <div
              key={`${day}-${h}`}
              title={`${WEEKDAYS[day]} ${clock(h)}–${clock((h + 1) % 24)}: ${formatHours(seconds)}`}
              className="h-5 rounded-sm bg-obs-800 overflow-hidden hover:ring-1 hover:ring-steel-secondary"
            >
              <div className="h-full bg-copper-bright" style={{ opacity: seconds / max }} />
            </div>
          )),
        ])}
        <span />
        {hours[0].map((_, h) => (
          <span key={h}>{h % 3 === 0 && String(h).padStart(2, '0')}</span>
        ))}
      </div>
      <div className="flex items-center gap-2 mt-3 text-[10px] text-steel-muted">
        0m
        <span className="w-24 h-2 rounded-sm bg-gradient-to-r from-obs-800 to-copper-bright" />
        {formatHours(max)} in the period
      </div>
    </div>
  )
}
