import { afterAll, describe, expect, it, vi } from 'vitest'
import { toValue } from 'vue'
import { useDateUtils } from '../app/composables/useDateUtils'
import { toZonedDateTime } from '../shared/utils/date'

/**
 * These bugs (shifted month grid, wrong "today" cell) are only visible outside of
 * UTC ~ periods built from local midnights did not line up with days parsed as UTC
 * once the offset was non-zero. Pin a timezone so the suite catches them everywhere.
 */
const ORIGINAL_TZ = process.env.TZ
process.env.TZ = 'Europe/Prague'

afterAll(() => {
  process.env.TZ = ORIGINAL_TZ
  vi.useRealTimers()
})

const NOW = '2026-09-14 01:30:00'
const NOW_INSTANT = toZonedDateTime(NOW)!.epochMilliseconds

vi.useFakeTimers({ toFake: ['Date'], now: NOW_INSTANT })
vi.stubGlobal('toValue', toValue)

const {
  getDaysInPeriod,
  getExtendedPeriod,
  getPeriod,
} = useDateUtils({ localeIso: 'cs-CZ' })

/**
 * Mirrors DatePicker: value -> period -> extended period -> day grid.
 */
function getCalendarGrid(utc: boolean, date = utc ? '2026-09-14T00:00:00.000Z' : '2026-09-14') {
  const period = getPeriod({ date, unit: 'month', utc })
  const extendedPeriod = getExtendedPeriod({
    date,
    unit: 'month',
    minCountOfWeeks: 6,
    utc,
  })

  return {
    internalValue: date,
    period,
    extendedPeriod,
    days: getDaysInPeriod(extendedPeriod, { currentPeriod: period, utc }),
  }
}

/** The September 2026 grid as the user sees it: Monday first, 6 weeks. */
const EXPECTED_DATES = Array.from({ length: 42 }, (_, idx) => {
  return Temporal.PlainDate.from('2026-08-31').add({ days: idx }).toString()
})

describe.each([false, true])('attendance calendar grid (utc: %s)', utc => {
  it('lays the month out on the same calendar dates that are displayed', () => {
    const { period, days } = getCalendarGrid(utc)

    expect(period.periodStart.toString()).toBe('2026-09-01')
    expect(period.periodEnd.toString()).toBe('2026-09-30')
    expect(days.map(day => day.dateString)).toEqual(EXPECTED_DATES)
    expect(days.map(day => day.dayOfMonth)).toEqual(EXPECTED_DATES.map(date => Temporal.PlainDate.from(date).day))
    expect(days.slice(0, 7).map(day => day.dayOfWeek)).toEqual([1, 2, 3, 4, 5, 6, 0])
  })
})

// A calendar shown in another zone than the one the code runs in, such as a
// browser hydrating server HTML, marks the day it is given as today
describe.each([false, true])('today given by the caller (utc: %s)', utc => {
  it('reads the current date on each read without one', () => {
    const { days } = getCalendarGrid(utc)

    vi.setSystemTime(toZonedDateTime('2026-09-15 00:30:00')!.epochMilliseconds)
    try {
      expect(days.filter(day => day.isToday).map(day => day.dateString)).toEqual(['2026-09-15'])
    } finally {
      vi.setSystemTime(NOW_INSTANT)
    }
  })
})
