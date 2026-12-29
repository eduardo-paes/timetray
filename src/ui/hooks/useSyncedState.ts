import { useState } from 'react'

/** Local state for an input that starts over whenever its source or `reset` changes. */
export function useSyncedState<T>(source: T, reset: unknown = null): [T, (value: T) => void] {
  const [value, setValue] = useState(source)
  const [seen, setSeen] = useState({ source, reset })
  if (seen.source !== source || seen.reset !== reset) {
    setSeen({ source, reset })
    setValue(source)
  }
  return [value, setValue]
}
