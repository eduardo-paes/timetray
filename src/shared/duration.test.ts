import { describe, expect, it } from 'vitest'
import { formatCompact, formatHours, parseHours, parseTimeInput } from './duration'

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

describe('parseTimeInput', () => {
  it.each([
    ['2', 120],
    ['1.5', 90],
    ['0,25', 15],
    ['.5', 30],
    ['1h30', 90],
    ['1:30', 90],
    ['', 0],
    ['0', 0],
  ])('reads "%s"', (text, minutes) => {
    expect(parseTimeInput(text)).toBe(minutes * 60)
  })

  it.each(['abc', '1:75', '-1'])('rejects "%s"', (text) => {
    expect(parseTimeInput(text)).toBeNull()
  })
})

describe('formatCompact', () => {
  it.each([
    [5400, '1h30'],
    [3900, '1h05'],
    [7200, '2h'],
    [2700, '45m'],
  ])('writes %i seconds as %s', (seconds, text) => {
    expect(formatCompact(seconds)).toBe(text)
    expect(parseTimeInput(text)).toBe(seconds)
  })
})
