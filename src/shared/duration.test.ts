import { describe, expect, it } from 'vitest'
import { formatHours, parseHours } from './duration'

describe('parseHours', () => {
  it.each([
    ['1h 30m', 90],
    ['1h30', 90],
    ['2H', 120],
    ['45m', 45],
    ['1:15', 75],
    ['1.5h', 90],
    ['1,5h', 90],
  ])('reads %s', (text, minutes) => {
    expect(parseHours(text)).toBe(minutes * 60)
  })

  it.each(['', '2', 'abc', '0m', '1:75', '-1h'])('rejects "%s"', (text) => {
    expect(parseHours(text)).toBeNull()
  })
})

describe('formatHours', () => {
  it.each([
    [0, '0m'],
    [45, '45m'],
    [120, '2h'],
    [135, '2h 15m'],
  ])('formats %i minutes as %s', (minutes, text) => {
    expect(formatHours(minutes * 60)).toBe(text)
  })
})
