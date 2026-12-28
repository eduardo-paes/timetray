import { describe, expect, it } from 'vitest'
import { datesIn, periodAround, shiftPeriod } from './Period'

describe('periodAround', () => {
  it('starts weeks on Monday, across month and year ends', () => {
    expect(periodAround('week', '2026-12-28')).toEqual({ from: '2026-12-28', to: '2027-01-03' })
    expect(periodAround('week', '2027-01-03')).toEqual({ from: '2026-12-28', to: '2027-01-03' })
  })

  it('covers the whole month or year', () => {
    expect(periodAround('month', '2028-02-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    expect(periodAround('year', '2026-06-01')).toEqual({ from: '2026-01-01', to: '2026-12-31' })
  })
})

describe('shiftPeriod', () => {
  it('moves by calendar months and years', () => {
    const march = { from: '2026-03-01', to: '2026-03-31' }
    expect(shiftPeriod('month', march, -1)).toEqual({ from: '2026-02-01', to: '2026-02-28' })
    const december = { from: '2026-12-01', to: '2026-12-31' }
    expect(shiftPeriod('month', december, 1)).toEqual({ from: '2027-01-01', to: '2027-01-31' })
    const year = { from: '2026-01-01', to: '2026-12-31' }
    expect(shiftPeriod('year', year, -1)).toEqual({ from: '2025-01-01', to: '2025-12-31' })
  })

  it('moves a custom range by its own length', () => {
    const range = { from: '2026-12-10', to: '2026-12-12' }
    expect(shiftPeriod('custom', range, -1)).toEqual({ from: '2026-12-07', to: '2026-12-09' })
  })
})

it('lists both ends of a range', () => {
  expect(datesIn({ from: '2026-12-31', to: '2027-01-01' })).toEqual(['2026-12-31', '2027-01-01'])
})
