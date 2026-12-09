import { afterAll, describe, expect, it, vi } from 'vitest'
import {
  endOf,
  formatDatePattern,
  isBetweenDates,
  isInstant,
  isPlainDate,
  isSameDay,
  isTemporalDate,
  isZonedDateTime,
  now,
  nowInstant,
  parseDatePattern,
  startOf,
  today,
  toInstant,
  toPlainDate,
  toZonedDateTime,
} from '../../shared/utils/date'
import { isEqual } from '../../shared/utils/is-equal'
import { isValidDate } from '../../shared/utils/is-valid-date'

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
  it('returns undefined for nil, empty, and invalid inputs instead of defaulting to now', () => {
    for (const bad of [undefined, null, '', '   ', 'not a date', '2026-02-30', '2026-13-01T10:00:00Z', Number.NaN, new Date('invalid')]) {
      expect(toPlainDate(bad as any)).toBeUndefined()
      expect(toZonedDateTime(bad as any)).toBeUndefined()
      expect(toInstant(bad as any)).toBeUndefined()
    }
  })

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

  it('preserves native Temporal types cleanly', () => {
    const pd = Temporal.PlainDate.from('2026-06-15')
    const zdt = pd.toZonedDateTime('Europe/Prague')
    const inst = zdt.toInstant()

    expect(isPlainDate(pd)).toBe(true)
    expect(isZonedDateTime(zdt)).toBe(true)
    expect(isInstant(inst)).toBe(true)
    expect(isTemporalDate(pd)).toBe(true)
    expect(isTemporalDate(zdt)).toBe(true)
    expect(isTemporalDate(inst)).toBe(true)
    expect(isValidDate(pd)).toBe(true)
    expect(isValidDate(zdt)).toBe(true)
    expect(isValidDate(inst)).toBe(true)

    expect(toPlainDate(pd)).toBe(pd)
    expect(toInstant(inst)).toBe(inst)
    expect(toZonedDateTime(zdt)).toBe(zdt)
    expect(toZonedDateTime(zdt, { utc: true })?.timeZoneId).toBe('UTC')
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

  it('respects Vitest fake Date timers in nowInstant, now, and today', () => {
    const fixed = Date.parse('2026-12-01T01:30:00.000Z')
    vi.useFakeTimers({ toFake: ['Date'], now: fixed })
    try {
      expect(nowInstant().epochMilliseconds).toBe(fixed)
      expect(today('Europe/Prague').toString()).toBe('2026-12-01')
      expect(today('America/New_York').toString()).toBe('2026-11-30')
      expect(now('UTC').toInstant().toString()).toBe('2026-12-01T01:30:00Z')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('boundaries and comparisons', () => {
  it('computes startOf and endOf for PlainDate', () => {
    const date = Temporal.PlainDate.from('2026-09-16') // Wednesday

    expect(startOf(date, 'year').toString()).toBe('2026-01-01')
    expect(endOf(date, 'year').toString()).toBe('2026-12-31')
    expect(startOf(date, 'quarter').toString()).toBe('2026-07-01')
    expect(endOf(date, 'quarter').toString()).toBe('2026-09-30')
    expect(startOf(date, 'month').toString()).toBe('2026-09-01')
    expect(endOf(date, 'month').toString()).toBe('2026-09-30')
    expect(startOf(date, 'isoWeek').toString()).toBe('2026-09-14') // Monday
    expect(endOf(date, 'isoWeek').toString()).toBe('2026-09-20') // Sunday
    expect(startOf(date, 'week').toString()).toBe('2026-09-13') // Sunday
    expect(endOf(date, 'week').toString()).toBe('2026-09-19') // Saturday
  })

  it('computes startOf and endOf for ZonedDateTime', () => {
    const zdt = Temporal.ZonedDateTime.from('2026-09-16T14:35:42.123[Europe/Prague]')

    expect(formatDatePattern(startOf(zdt, 'minute'), 'YYYY-MM-DD HH:mm:ss.SSS')).toBe('2026-09-16 14:35:00.000')
    expect(formatDatePattern(endOf(zdt, 'day'), 'YYYY-MM-DD HH:mm:ss.SSS')).toBe('2026-09-16 23:59:59.999')
    expect(startOf(zdt, 'month').toPlainDate().toString()).toBe('2026-09-01')
  })

  it('checks isSameDay and isBetweenDates', () => {
    const a = Temporal.PlainDate.from('2026-06-15')
    const b = Temporal.ZonedDateTime.from('2026-06-15T23:59:00[Europe/Prague]')
    const c = Temporal.PlainDate.from('2026-06-16')

    expect(isSameDay(a, b)).toBe(true)
    expect(isSameDay(a, c)).toBe(false)

    const start = Temporal.PlainDate.from('2026-06-10')
    const end = Temporal.PlainDate.from('2026-06-20')

    expect(isBetweenDates(start, start, end, '[]')).toBe(true)
    expect(isBetweenDates(start, start, end, '()')).toBe(false)
    expect(isBetweenDates(a, end, start, '[]')).toBe(true)
  })
})

describe('formatDatePattern and parseDatePattern', () => {
  it('formats tokens and escaped literals', () => {
    const zdt = Temporal.ZonedDateTime.from('2026-06-15T14:05:09.042[Europe/Prague]')

    expect(formatDatePattern(zdt, 'DD.MM.YYYY HH:mm:ss.SSS')).toBe('15.06.2026 14:05:09.042')
    expect(formatDatePattern(zdt, 'YYYY-MM-DD[T]HH:mm[Z]')).toBe('2026-06-15T14:05Z')
    expect(formatDatePattern(zdt, 'MMMM dddd', 'en-US')).toBe('June Monday')
  })

  it('strictly parses formatted strings and rejects rollover dates', () => {
    expect(parseDatePattern('15.06.2026', 'DD.MM.YYYY')?.toPlainDate().toString()).toBe('2026-06-15')
    expect(parseDatePattern('06/15/2026 02:30 PM', 'MM/DD/YYYY hh:mm A')?.toString()).toBe('2026-06-15T14:30:00')
    expect(parseDatePattern('30.02.2026', 'DD.MM.YYYY')).toBeUndefined()
    expect(parseDatePattern('2026-06-15', 'DD.MM.YYYY')).toBeUndefined()
  })
})

describe('isEqual with Temporal values', () => {
  it('compares Temporal instances by value', () => {
    expect(isEqual(Temporal.PlainDate.from('2026-12-09'), Temporal.PlainDate.from('2026-12-09'))).toBe(true)
    expect(isEqual(Temporal.PlainDate.from('2026-12-09'), Temporal.PlainDate.from('2026-12-10'))).toBe(false)
    expect(isEqual(
      Temporal.ZonedDateTime.from('2026-12-09T10:30:00[Europe/Prague]'),
      Temporal.ZonedDateTime.from('2026-12-09T10:30:00[Europe/Prague]'),
    )).toBe(true)
    expect(isEqual(
      Temporal.ZonedDateTime.from('2026-12-09T10:30:00[Europe/Prague]'),
      Temporal.ZonedDateTime.from('2026-12-09T09:30:00[UTC]'),
    )).toBe(false)
    expect(isEqual(
      Temporal.Instant.from('2026-12-09T09:30:00Z'),
      Temporal.Instant.from('2026-12-09T09:30:00Z'),
    )).toBe(true)
    expect(isEqual(
      Temporal.Duration.from({ hours: 2, minutes: 30 }),
      Temporal.Duration.from({ hours: 2, minutes: 30 }),
    )).toBe(true)
    expect(isEqual(
      { date: Temporal.PlainDate.from('2026-12-09') },
      { date: Temporal.PlainDate.from('2026-12-09') },
    )).toBe(true)
  })
})
