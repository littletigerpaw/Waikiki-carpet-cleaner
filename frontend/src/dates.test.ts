import { describe, expect, it } from 'vitest'
import { addDays, formatDay, parseDay, startOfWeek, weekDays } from './dates'

describe('calendar date helpers', () => {
  it('parses YYYY-MM-DD as a local date (not UTC)', () => {
    const d = parseDay('2026-12-01')
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 11, 1])
    expect(formatDay(d)).toBe('2026-12-01')
  })

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('weeks start on Monday', () => {
    expect(startOfWeek('2026-11-30')).toBe('2026-11-30') // Monday
    expect(startOfWeek('2026-12-06')).toBe('2026-11-30') // Sunday belongs to the same week
    expect(startOfWeek('2026-12-02')).toBe('2026-11-30') // Wednesday
  })

  it('lists the 7 days of the week', () => {
    expect(weekDays('2026-12-03')).toEqual([
      '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06',
    ])
  })
})
