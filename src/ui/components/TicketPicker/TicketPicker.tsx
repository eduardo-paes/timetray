import { KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown, Loader2, Search, X } from 'lucide-react'
import { JiraIssue } from '../../../infrastructure/jira/JiraClient'

const KEY = /^[A-Z][A-Z0-9_]*-\d+$/

interface Props {
  selected: string[]
  onChange: (selected: string[]) => void
  /** Null while Jira is still being read. */
  issues: JiraIssue[] | null
  error: string | null
  /** Reads the title of a ticket that is not among the user's, or null when Jira has none. */
  lookup: (key: string) => Promise<string | null>
  /** One ticket at most: picking another replaces it. */
  single?: boolean
  disabled?: boolean
}

export function TicketPicker(props: Props) {
  const { selected, onChange, issues, error, lookup, single, disabled } = props
  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [found, setFound] = useState<Record<string, string | null>>({})
  const asked = useRef(new Set<string>())

  const typed = query.trim().toUpperCase()
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const known = issues ?? []
  const matches = known.filter((issue) => {
    const text = `${issue.key} ${issue.summary}`.toLowerCase()
    return words.every((w) => text.includes(w))
  })
  // A ticket assigned to someone else can still be typed by its key
  const canAddTyped = KEY.test(typed) && !known.some((i) => i.key === typed)
  const summaries = new Map<string, string | null>(Object.entries(found))
  for (const issue of known) summaries.set(issue.key, issue.summary)
  const options: Array<JiraIssue | { key: string; summary: undefined; status: '' }> = canAddTyped
    ? [{ key: typed, summary: undefined, status: '' }, ...matches]
    : matches
  const unknown = [...selected, ...(canAddTyped ? [typed] : [])].filter(
    (key) => issues !== null && !summaries.has(key),
  )
  const unknownKeys = unknown.join(' ')

  useEffect(() => {
    if (!unknownKeys) return
    // Wait for a pause in typing, so PROJ-1, PROJ-12 and PROJ-123 are not all looked up
    const timer = setTimeout(() => {
      for (const key of unknownKeys.split(' ')) {
        if (asked.current.has(key)) continue
        asked.current.add(key)
        lookup(key)
          .catch(() => null)
          .then((summary) => setFound((f) => ({ ...f, [key]: summary })))
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [unknownKeys, lookup])
  const active = Math.min(highlight, Math.max(options.length - 1, 0))

  function toggle(key: string) {
    if (single) {
      onChange(selected.includes(key) ? [] : [key])
      setIsOpen(false)
    } else {
      onChange(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key])
    }
    setQuery('')
    setHighlight(0)
    inputRef.current?.focus()
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setIsOpen(true)
      const step = e.key === 'ArrowDown' ? 1 : -1
      setHighlight((active + step + options.length) % Math.max(options.length, 1))
    } else if (e.key === 'Enter' && isOpen && options[active]) {
      e.preventDefault()
      toggle(options[active].key)
    } else if (e.key === 'Escape' && isOpen) {
      e.stopPropagation()
      setIsOpen(false)
    } else if (e.key === 'Backspace' && !query && selected.length > 0) {
      onChange(selected.slice(0, -1))
    }
  }

  return (
    <div
      className="relative"
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setIsOpen(false)}
    >
      <div
        onClick={() => inputRef.current?.focus()}
        className={`flex items-center gap-2 min-h-10 px-2.5 py-1.5 rounded-[10px] border bg-obs-800 transition-colors cursor-text ${
          isOpen ? 'border-copper/60' : 'border-obs-500 hover:border-steel-disabled'
        } ${disabled ? 'opacity-50 pointer-events-none' : ''}`}
      >
        <Search size={14} className="text-steel-muted shrink-0" />
        <div className="flex flex-1 min-w-0 flex-wrap items-center gap-1.5">
          {selected.map((key) => (
            <span
              key={key}
              title={summaries.get(key) ?? undefined}
              className="ticket-chip flex items-center gap-1.5 max-w-full pl-2 pr-1 py-0.5 rounded-[6px] bg-copper/15 border border-copper/30 text-xs text-copper-bright"
            >
              <span className="font-mono shrink-0">{key}</span>
              {summaries.get(key) && (
                <span className="max-w-44 truncate text-steel-secondary">{summaries.get(key)}</span>
              )}
              <button
                type="button"
                aria-label={`Remove ${key}`}
                onClick={(e) => {
                  e.stopPropagation()
                  toggle(key)
                }}
                className="p-0.5 rounded-sm hover:bg-copper/20"
              >
                <X size={11} />
              </button>
            </span>
          ))}
          <input
            ref={inputRef}
            role="combobox"
            aria-label="Tickets"
            aria-expanded={isOpen}
            aria-controls={listId}
            aria-activedescendant={isOpen && options[active] ? `${listId}-${active}` : undefined}
            value={query}
            disabled={disabled}
            placeholder={
              selected.length === 0
                ? 'Search your tickets or type a key'
                : single
                  ? 'Search to change it…'
                  : 'Add another…'
            }
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value)
              setHighlight(0)
              setIsOpen(true)
            }}
            onKeyDown={onKeyDown}
            className="flex-1 min-w-32 bg-transparent text-sm text-steel-primary placeholder:text-steel-muted outline-hidden"
          />
        </div>
        {issues === null ? (
          <Loader2 size={14} className="text-steel-muted animate-spin shrink-0" />
        ) : (
          <ChevronDown
            size={14}
            className={`text-steel-muted shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        )}
      </div>

      {isOpen && (
        <ul
          id={listId}
          role="listbox"
          aria-multiselectable={!single}
          className="ticket-menu absolute z-10 left-0 right-0 mt-1.5 max-h-64 overflow-y-auto py-1 rounded-[10px] border border-obs-500 bg-obs-800 shadow-2xl"
        >
          {options.map((option, i) => {
            const isChecked = selected.includes(option.key)
            return (
              <li
                key={option.key}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={isChecked}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => toggle(option.key)}
                onMouseMove={() => setHighlight(i)}
                className={`flex items-center gap-2.5 px-3 py-2 cursor-pointer text-sm ${
                  i === active ? 'bg-obs-700' : ''
                }`}
              >
                <span
                  className={`flex items-center justify-center w-4 h-4 ${single ? 'rounded-full' : 'rounded-[4px]'} border shrink-0 transition-colors ${
                    isChecked ? 'bg-copper border-copper text-obs-950' : 'border-steel-disabled'
                  }`}
                >
                  {isChecked && <Check size={11} strokeWidth={3} />}
                </span>
                <span className="font-mono text-xs text-steel-secondary shrink-0">
                  {option.key}
                </span>
                <span className="flex-1 min-w-0 truncate text-steel-primary">
                  {option.summary ?? <TypedTitle title={summaries.get(option.key)} />}
                </span>
                {option.status && (
                  <span className="text-[10px] uppercase tracking-wide text-steel-muted shrink-0">
                    {option.status}
                  </span>
                )}
              </li>
            )
          })}
          {options.length === 0 && (
            <li className="px-3 py-2 text-xs text-steel-muted">
              {issues === null
                ? 'Reading your tickets from Jira…'
                : error
                  ? `Jira could not be read: ${error}`
                  : known.length === 0
                    ? 'No open tickets assigned to you. Type a key like PROJ-12.'
                    : 'No ticket matches. Type its key to add it.'}
            </li>
          )}
        </ul>
      )}
    </div>
  )
}

function TypedTitle({ title }: { title: string | null | undefined }) {
  if (title) return <>{title}</>
  return (
    <span className="text-steel-muted">
      {title === undefined ? 'Looking it up in Jira…' : 'Not found in Jira. Add it anyway'}
    </span>
  )
}
