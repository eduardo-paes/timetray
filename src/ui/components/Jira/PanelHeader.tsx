import { ChevronLeft, ChevronRight, X } from 'lucide-react'

interface Props {
  title: string
  period: string
  onPrev: () => void
  onNext: () => void
  onClose: () => void
}

export function PanelHeader({ title, period, onPrev, onNext, onClose }: Props) {
  const navCls = 'p-1 text-steel-muted hover:text-steel-primary transition-colors'
  return (
    <div className="flex items-center gap-6 px-8 py-5 border-b border-obs-500/60 flex-shrink-0">
      <h2 className="text-lg font-semibold text-steel-primary">{title}</h2>
      <div className="flex items-center gap-1">
        <button onClick={onPrev} aria-label="Previous" className={navCls}>
          <ChevronLeft size={16} />
        </button>
        <span className="text-sm text-steel-secondary min-w-40 text-center">{period}</span>
        <button onClick={onNext} aria-label="Next" className={navCls}>
          <ChevronRight size={16} />
        </button>
      </div>
      <button
        onClick={onClose}
        aria-label="Close"
        className="ml-auto text-steel-disabled hover:text-steel-secondary transition-colors"
      >
        <X size={16} />
      </button>
    </div>
  )
}

export function ConnectNotice({ onOpenSettings }: { onOpenSettings: () => void }) {
  return (
    <div className="mb-4 flex items-center justify-between px-4 py-3 rounded-[10px] bg-copper/10 border border-copper/40 text-sm text-steel-secondary">
      Jira is not connected yet.
      <button onClick={onOpenSettings} className="text-copper-bright hover:underline">
        Connect in Settings
      </button>
    </div>
  )
}
