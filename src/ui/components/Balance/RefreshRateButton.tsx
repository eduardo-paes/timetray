import { useState } from 'react'
import { Check, RefreshCw } from 'lucide-react'

const DONE_MS = 1500

type Status = 'idle' | 'busy' | 'done' | 'failed'

export function RefreshRateButton({ onRefresh }: { onRefresh: () => Promise<void> }) {
  const [status, setStatus] = useState<Status>('idle')

  async function handleClick() {
    setStatus('busy')
    try {
      await onRefresh()
      // The rate is often the same as before, so confirm that the click did something
      setStatus('done')
      setTimeout(() => setStatus((s) => (s === 'done' ? 'idle' : s)), DONE_MS)
    } catch (e) {
      console.warn('[TimeTray] Exchange rate refresh failed:', e)
      setStatus('failed')
    }
  }

  return (
    <span className="inline-flex items-center gap-1 align-middle">
      <button
        type="button"
        onClick={handleClick}
        disabled={status === 'busy'}
        aria-label="Get the current rate"
        title="Get the current rate"
        className="p-0.5 text-steel-muted hover:text-copper-bright transition-colors"
      >
        {status === 'done' ? (
          <Check size={12} className="text-copper-bright" />
        ) : (
          <RefreshCw size={12} className={status === 'busy' ? 'animate-spin' : ''} />
        )}
      </button>
      {status === 'failed' && (
        <span className="text-[10px] text-red-400">Could not get the rate</span>
      )}
    </span>
  )
}
