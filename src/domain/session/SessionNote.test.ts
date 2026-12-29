import { describe, expect, it } from 'vitest'
import { joinNote, projectOf, splitNote } from './SessionNote'

describe('splitNote', () => {
  it('takes the tickets out of the note', () => {
    expect(splitNote('PROJ-1, proj-2: fix the login', ['PROJ'])).toEqual({
      tickets: ['PROJ-1', 'PROJ-2'],
      note: 'fix the login',
    })
  })

  it('leaves keys of unknown projects in the note', () => {
    expect(splitNote('UTF-8 bug in PROJ-3', ['PROJ'])).toEqual({
      tickets: ['PROJ-3'],
      note: 'UTF-8 bug in',
    })
  })

  it('reads an empty description', () => {
    expect(splitNote(null, ['PROJ'])).toEqual({ tickets: [], note: '' })
  })
})

describe('joinNote', () => {
  it('puts the tickets first, and gives null when empty', () => {
    expect(joinNote(['PROJ-1', 'OPS-2'], ' review ')).toBe('PROJ-1 OPS-2 review')
    expect(joinNote([], '  ')).toBeNull()
  })

  it('round-trips through splitNote', () => {
    const text = joinNote(['PROJ-1'], 'pairing')
    expect(splitNote(text, ['PROJ'])).toEqual({ tickets: ['PROJ-1'], note: 'pairing' })
  })
})

describe('projectOf', () => {
  it('reads the project of a key', () => {
    expect(projectOf('MY_PROJ-12')).toBe('MY_PROJ')
  })
})
