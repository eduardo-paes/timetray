import { useState } from 'react'
import { Balance, BalanceSettings, Bucket, toTarget } from '../../../domain/balance/Balance'
import { formatHours } from '../../../shared/duration'
import { formatMoney, formatMoneyShort } from '../../../shared/money'
import { formatDay } from '../Dashboard/formatDay'

const MAX_LABELS = 10

export type ChartMode = 'accumulated' | 'each'

interface Props {
  balance: Balance
  settings: BalanceSettings
  mode: ChartMode
  today: string
  onOpen: (bucket: Bucket) => void
}

/** Round gridline spacing that gives the axis at most 5 steps. */
function gridStep(max: number): number {
  const power = 10 ** Math.floor(Math.log10(max / 5))
  return [1, 2, 2.5, 5, 10].map((n) => n * power).find((step) => max / step <= 5) ?? 10 * power
}

function bucketLabel({ from, to }: Bucket, isShort = false): string {
  const date = new Date(`${from}T12:00:00`)
  if (from !== to) {
    const month = isShort ? 'short' : 'long'
    return date.toLocaleDateString('en-US', isShort ? { month } : { month, year: 'numeric' })
  }
  return isShort
    ? date.toLocaleDateString('en-US', { day: 'numeric', month: 'short' })
    : formatDay(from)
}

export function BalanceChart({ balance, settings, mode, today, onOpen }: Props) {
  const [hovered, setHovered] = useState<number | null>(null)
  const { buckets, forecastSeconds } = balance
  const isAccumulated = mode === 'accumulated'
  const money = (seconds: number) => toTarget(seconds, settings)
  const valueOf = (b: Bucket) => money(isAccumulated ? b.accumulated : b.seconds)

  const max = Math.max(
    ...buckets.map(valueOf),
    isAccumulated && forecastSeconds !== null ? money(forecastSeconds) : 0,
  )
  const step = gridStep(max)
  const top = Math.ceil(max / step) * step
  const lines = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step)

  const x = (i: number) => ((i + 0.5) / buckets.length) * 100
  const y = (value: number) => 100 - (value / top) * 100
  const started = buckets.filter((b) => b.from <= today)
  const current = started.length - 1
  const points = started.map((b, i) => `${x(i)},${y(valueOf(b))}`).join(' L')
  const labelEvery = Math.ceil(buckets.length / MAX_LABELS)
  const active = hovered !== null ? started[hovered] : undefined

  return (
    <div className="pl-14 pt-10 pb-7">
      <div className="relative h-52">
        {lines.map((value) => (
          <div
            key={value}
            className="absolute inset-x-0 border-t border-obs-500"
            style={{ top: `${y(value)}%` }}
          >
            <span className="absolute right-full mr-2 -translate-y-1/2 text-[10px] text-steel-muted tabular-nums whitespace-nowrap">
              {formatMoneyShort(value, settings.targetCurrency)}
            </span>
          </div>
        ))}

        {isAccumulated && current >= 0 && (
          <>
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden
              className="absolute inset-0 w-full h-full overflow-visible"
            >
              <defs>
                <linearGradient id="balance-area" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#E89A47" stopOpacity="0.35" />
                  <stop offset="1" stopColor="#C87A2B" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              <path d={`M${x(0)},100 L${points} L${x(current)},100 Z`} fill="url(#balance-area)" />
              <path
                d={`M${points}`}
                fill="none"
                stroke="#E89A47"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
              {forecastSeconds !== null && (
                <path
                  d={`M${x(current)},${y(valueOf(started[current]))} L${x(buckets.length - 1)},${y(money(forecastSeconds))}`}
                  fill="none"
                  stroke="#7F756C"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </svg>
            <span
              className="absolute w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-copper-bright ring-4 ring-copper/25 pointer-events-none"
              style={{
                left: `${x(hovered ?? current)}%`,
                top: `${y(valueOf(active ?? started[current]))}%`,
              }}
            />
          </>
        )}

        <div className="absolute inset-0 flex">
          {buckets.map((bucket, i) => (
            <button
              key={bucket.from}
              disabled={i > current}
              onClick={() => onOpen(bucket)}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered(i)}
              onBlur={() => setHovered(null)}
              aria-label={`${bucketLabel(bucket)}: ${formatMoney(valueOf(bucket), settings.targetCurrency)}`}
              className="relative flex-1 min-w-0 h-full px-px flex items-end justify-center outline-hidden"
            >
              {isAccumulated ? (
                hovered === i && i <= current && <span className="w-px h-full bg-steel-disabled" />
              ) : (
                <span
                  className={`w-full max-w-8 rounded-t transition-colors ${
                    hovered === i ? 'bg-copper-bright' : 'bg-copper'
                  }`}
                  style={{ height: `${100 - y(valueOf(bucket))}%` }}
                />
              )}
              {i % labelEvery === 0 && (
                <span className="absolute top-full mt-2 text-[10px] text-steel-muted whitespace-nowrap">
                  {bucketLabel(bucket, true)}
                </span>
              )}
            </button>
          ))}
        </div>

        {active && hovered !== null && (
          <div
            className="absolute bottom-full mb-1 -translate-x-1/2 px-2.5 py-1.5 rounded-sm bg-obs-600 text-xs text-steel-primary whitespace-nowrap pointer-events-none"
            style={{ left: `clamp(6rem, ${x(hovered)}%, 100% - 6rem)` }}
          >
            <b className="tabular-nums">{formatMoney(valueOf(active), settings.targetCurrency)}</b>{' '}
            <span className="text-steel-secondary">
              {isAccumulated ? 'by ' : ''}
              {bucketLabel(active)} ·{' '}
              {formatHours(isAccumulated ? active.accumulated : active.seconds)}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
