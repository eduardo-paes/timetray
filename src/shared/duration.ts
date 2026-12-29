export function formatHours(seconds: number): string {
  const minutes = Math.round(seconds / 60)
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m}m`
  return m === 0 ? `${h}h` : `${h}h ${m}m`
}

/** Seconds, or null when the text has no unit (a bare "2" could be hours or minutes). */
export function parseHours(text: string): number | null {
  const input = text.trim().toLowerCase().replace(',', '.')
  const clock = /^(\d+):([0-5]\d)$/.exec(input)
  const units = /^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*m?)?$/.exec(input)
  let minutes = 0
  if (clock) minutes = Number(clock[1]) * 60 + Number(clock[2])
  else if (units && /[hm]/.test(input)) {
    minutes = Math.round(Number(units[1] ?? 0) * 60) + Number(units[2] ?? 0)
  }
  return minutes > 0 ? minutes * 60 : null
}

/** Fits narrow table cells: "1h30", "45m". */
export function formatCompact(seconds: number): string {
  const minutes = Math.round(seconds / 60)
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m}m`
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`
}

/** Like parseHours, but a bare number means hours, as in most timesheets, and empty means zero. */
export function parseTimeInput(text: string): number | null {
  const input = text.trim().replace(',', '.')
  if (input === '') return 0
  if (/^\d*\.?\d+$/.test(input)) return Math.round(Number(input) * 60) * 60
  return parseHours(input)
}
