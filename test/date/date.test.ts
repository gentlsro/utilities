import { afterAll, describe, expect, it, vi } from 'vitest'
import {
  parseDatePattern,
  toInstant,
  toPlainDate,
  toZonedDateTime,
} from '../../shared/utils/date'

const ORIGINAL_TZ = process.env.TZ
process.env.TZ = 'Europe/Prague'

afterAll(() => {
  vi.useRealTimers()
  if (ORIGINAL_TZ === undefined) {
    delete process.env.TZ
  } else {
    process.env.TZ = ORIGINAL_TZ
  }
})

describe('temporal conversions', () => {
  it('parses ISO dates, year-months, wall-clock datetimes, instants, and zoned strings', () => {
    expect(toPlainDate('2026-06-15')?.toString()).toBe('2026-06-15')
    expect(toPlainDate('2026-06')?.toString()).toBe('2026-06-01')
    expect(toPlainDate('2026-06-15T23:30:00.000Z', { utc: true })?.toString()).toBe('2026-06-15')
    expect(toPlainDate('2026-06-15T23:30:00.000Z', { timeZone: 'Europe/Prague' })?.toString()).toBe('2026-06-16')
    expect(toPlainDate('2026-06-15T23:30:00.000Z', { timeZone: 'America/New_York' })?.toString()).toBe('2026-06-15')

    const wall = toZonedDateTime('2026-06-15 14:30:00')!
    expect(wall.timeZoneId).toBe('Europe/Prague')
    expect(wall.hour).toBe(14)
    expect(wall.minute).toBe(30)

    const utc = toZonedDateTime('2026-06-15 14:30:00', { utc: true })!
    expect(utc.timeZoneId).toBe('UTC')
    expect(utc.toInstant().toString()).toBe('2026-06-15T14:30:00Z')

    const bracketed = toZonedDateTime('2026-06-15T14:30:00+02:00[Europe/Prague]')!
    expect(bracketed.timeZoneId).toBe('Europe/Prague')
    expect(bracketed.hour).toBe(14)

    // Short offset form (+09)
    expect(toInstant('2026-06-15T14:30:00.000+09')?.toString()).toBe('2026-06-15T05:30:00Z')
  })

  it('handles DST transitions via Temporal semantics', () => {
    // 2024-03-31 02:30 is skipped in Europe/Prague (spring forward 02:00 -> 03:00)
    const springGap = toZonedDateTime('2024-03-31 02:30', { timeZone: 'Europe/Prague' })!
    expect(springGap.hour).toBe(3)
    expect(springGap.minute).toBe(30)
    expect(springGap.offset).toBe('+02:00')

    // Calendar day arithmetic across DST keeps wall-clock time
    const beforeDst = Temporal.ZonedDateTime.from('2024-03-30T10:00:00[Europe/Prague]')
    const afterDst = beforeDst.add({ days: 2 })
    expect(afterDst.hour).toBe(10)
    expect(afterDst.offset).toBe('+02:00')
  })
})

describe('formatDatePattern and parseDatePattern', () => {
  it('strictly parses formatted strings and rejects rollover dates', () => {
    expect(parseDatePattern('15.06.2026', 'DD.MM.YYYY')?.toPlainDate().toString()).toBe('2026-06-15')
    expect(parseDatePattern('06/15/2026 02:30 PM', 'MM/DD/YYYY hh:mm A')?.toString()).toBe('2026-06-15T14:30:00')
    expect(parseDatePattern('30.02.2026', 'DD.MM.YYYY')).toBeUndefined()
    expect(parseDatePattern('2026-06-15', 'DD.MM.YYYY')).toBeUndefined()
  })
})
