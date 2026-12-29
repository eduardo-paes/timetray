import { KeyboardEvent, useRef } from 'react'
import { formatCompact, parseTimeInput } from '../../../shared/duration'
import { CellStatus } from './useTimesheet'
import { focusCell } from './cells'
import { useSyncedState } from '../../hooks/useSyncedState'

interface Props {
  seconds: number
  /** Tracked time shown, faded, while the cell is empty. */
  ghost: number | null
  /** Tracked time waits to be sent although the cell has a value. */
  hasWaiting: boolean
  /** The cell sums several worklogs. */
  isSplit?: boolean
  status?: CellStatus
  disabled?: boolean
  /** Row and column, for moving with the arrow keys like in a spreadsheet. */
  position: [number, number]
  label: string
  title?: string
  onCommit: (seconds: number) => void
  onAccept: () => void
}

export function TimeInput(props: Props) {
  const initial = props.seconds > 0 ? formatCompact(props.seconds) : ''
  const isSaving = props.status?.state === 'saving'
  const hasError = props.status?.state === 'error'
  // Follows Jira, and goes back to its value when a save fails
  const [text, setText] = useSyncedState(initial, hasError)
  const parsed = parseTimeInput(text)
  const canAccept = props.ghost !== null || props.hasWaiting

  // The same value is never sent twice while Jira has not answered yet
  const sent = useRef<{ initial: string; seconds: number } | null>(null)

  function finish() {
    if (text === initial || parsed === null) return
    if (!hasError && sent.current?.initial === initial && sent.current.seconds === parsed) return
    sent.current = { initial, seconds: parsed }
    setText(parsed > 0 ? formatCompact(parsed) : '')
    props.onCommit(parsed)
  }

  // Leaving the input saves it on blur; only save here when there is nowhere to go
  function move(rows: number, cols: number) {
    if (!focusCell(props.position[0] + rows, props.position[1] + cols)) finish()
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    const input = e.currentTarget
    const isAllSelected = input.selectionStart === 0 && input.selectionEnd === text.length
    if (e.key === 'Enter') {
      e.preventDefault()
      if (parsed === null) return
      if (text === initial && canAccept) props.onAccept()
      move(1, 0)
    } else if (e.key === 'Escape') {
      setText(initial)
      input.blur()
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      move(e.key === 'ArrowUp' ? -1 : 1, 0)
    } else if (e.key === 'ArrowLeft' && (isAllSelected || input.selectionEnd === 0)) {
      e.preventDefault()
      move(0, -1)
    } else if (e.key === 'ArrowRight' && (isAllSelected || input.selectionStart === text.length)) {
      e.preventDefault()
      move(0, 1)
    }
  }

  const stateCls = hasError
    ? 'ring-1 ring-inset ring-red-500/70 text-red-300'
    : props.status?.state === 'saved'
      ? 'bg-copper/15'
      : parsed === null
        ? 'ring-1 ring-inset ring-red-500/50'
        : ''

  return (
    <div className="relative h-full">
      <input
        data-cell={props.position.join(':')}
        aria-label={props.label}
        title={props.status?.state === 'error' ? props.status.message : props.title}
        value={text}
        placeholder={props.ghost ? formatCompact(props.ghost) : ''}
        disabled={props.disabled || isSaving}
        onChange={(e) => setText(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={() => (parsed === null ? setText(initial) : finish())}
        onKeyDown={handleKeyDown}
        className={`w-full h-full min-h-9 bg-transparent px-1.5 text-center font-mono tabular-nums text-steel-primary transition-colors duration-500 placeholder:text-copper/60 focus:outline-hidden focus:bg-obs-700 focus:ring-1 focus:ring-inset focus:ring-copper disabled:cursor-default ${
          isSaving ? 'animate-pulse text-steel-muted' : ''
        } ${stateCls}`}
      />
      {props.hasWaiting && !isSaving && (
        <button
          tabIndex={-1}
          aria-label="Send tracked time"
          title={props.title}
          disabled={props.disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={props.onAccept}
          className="absolute top-1 right-1 size-1.5 rounded-full bg-copper-bright hover:scale-150 transition-transform"
        />
      )}
      {props.isSplit && (
        <span className="pointer-events-none absolute bottom-0.5 right-1 text-[8px] leading-none text-steel-disabled">
          •••
        </span>
      )}
    </div>
  )
}
