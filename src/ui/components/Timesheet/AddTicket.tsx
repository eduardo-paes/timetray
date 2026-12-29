import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Timesheet } from './useTimesheet'

export function AddTicket({ sheet, disabled }: { sheet: Timesheet; disabled: boolean }) {
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isChecking, setIsChecking] = useState(false)

  async function submit() {
    if (!text.trim()) return
    setIsChecking(true)
    const problem = await sheet.addTicket(text)
    setIsChecking(false)
    setError(problem)
    if (!problem) setText('')
  }

  return (
    <div className="flex items-center gap-2 text-steel-muted" title={error ?? undefined}>
      <Plus size={12} className="shrink-0" aria-hidden />
      <input
        aria-label="Add a ticket"
        value={text}
        placeholder="Add ticket"
        disabled={disabled || isChecking}
        onChange={(e) => {
          setText(e.target.value)
          setError(null)
        }}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
        onBlur={() => !text.trim() && setError(null)}
        className={`w-full bg-transparent py-1 font-mono text-[11px] text-steel-primary placeholder:font-sans placeholder:text-xs placeholder:text-steel-muted focus:outline-hidden ${
          isChecking ? 'animate-pulse' : ''
        }`}
      />
      {error && <span className="max-w-40 truncate text-[11px] text-red-400">{error}</span>}
    </div>
  )
}
