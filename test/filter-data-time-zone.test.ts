import { afterAll, describe, expect, it } from 'vitest'
import { ComparatorEnum } from '$comparatorEnum'

import { filterData } from '../app/functions/filter-data'
import { normalizeText } from '../shared/utils/normalize-text'

/**
 * A Prague browser hydrating the HTML of a UTC server reads date filters in
 * the server's zone (`timeZone`). Failure modes:
 *  T1 the browser read the day of `2026-01-01T23:30Z` in Prague (2 January)
 *     while the server read it in UTC (1 January), so `= 2026-01-02` kept the
 *     row on one side only and the totals differed;
 *  T2 a date without a zone or a `Date` built at local midnight moved with the
 *     zone, so it left its day;
 *  T3 the zone applied while dates are read in UTC.
 */

// Node applies a changed `TZ` to later Date calls
const ORIGINAL_TZ = process.env.TZ
process.env.TZ = 'Europe/Prague'

afterAll(() => {
  // Assigning `undefined` would set the zone named "undefined"
  if (ORIGINAL_TZ === undefined) {
    delete process.env.TZ
  } else {
    process.env.TZ = ORIGINAL_TZ
  }
})

const LATE_EVENING_UTC = '2026-01-01T23:30:00.000Z'

const rows = [
  { id: 1, day: LATE_EVENING_UTC },
  { id: 2, day: Date.parse(LATE_EVENING_UTC) },
  { id: 3, day: '2026-01-02T00:30:00' },
  { id: 4, day: new Date(2026, 0, 2) },
]

function ids(options: {
  comparator: ComparatorEnum
  value: unknown
  timeZone?: string
  useUtc?: boolean
}) {
  const { comparator, value, timeZone, useUtc = false } = options

  return filterData({
    data: rows,
    filters: [{ field: 'day', comparator, value, dataType: 'date' }],
    normalizeText,
    useUtc,
    timeZone,
  }).map(row => row.id)
}

describe('filterData dates in a time zone', () => {
  it('reads the day of an instant in the given zone (T1)', () => {
    expect(ids({ comparator: ComparatorEnum.EQUAL, value: '2026-01-02', timeZone: 'UTC' })).toEqual([3, 4])
    expect(ids({ comparator: ComparatorEnum.NOT_EQUAL, value: '2026-01-02', timeZone: 'UTC' })).toEqual([1, 2])
    expect(ids({ comparator: ComparatorEnum.IN, value: ['2026-01-01'], timeZone: 'UTC' })).toEqual([1, 2])
  })
})
