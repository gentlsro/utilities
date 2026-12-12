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
  it('runs in a zone where the instant falls on 2 January', () => {
    expect(new Date(LATE_EVENING_UTC).getDate()).toBe(2)
  })

  it('reads the day of an instant in the given zone (T1)', () => {
    expect(ids({ comparator: ComparatorEnum.EQUAL, value: '2026-01-02', timeZone: 'UTC' })).toEqual([3, 4])
    expect(ids({ comparator: ComparatorEnum.NOT_EQUAL, value: '2026-01-02', timeZone: 'UTC' })).toEqual([1, 2])
    expect(ids({ comparator: ComparatorEnum.IN, value: ['2026-01-01'], timeZone: 'UTC' })).toEqual([1, 2])
  })

  it('reads an instant filter value in the given zone too', () => {
    const value = '2026-01-02T00:00:00.000Z'

    // 2 January in UTC; the instants of the rows are still on 1 January there
    expect(ids({ comparator: ComparatorEnum.EQUAL, value, timeZone: 'UTC' })).toEqual([3, 4])
  })

  it('orders an instant against a date without a zone as in the given zone', () => {
    // A UTC server: 23:30 on 1 January is before 2 January
    expect(ids({ comparator: ComparatorEnum.LESS_THAN, value: '2026-01-02', timeZone: 'UTC' })).toEqual([1, 2])
    expect(ids({ comparator: ComparatorEnum.LESS_THAN, value: '2026-01-02' })).toEqual([])
  })

  it.each(['date', 'dateSimple', 'datetime', 'timestamp'] as const)('compares %s bounds at display precision', dataType => {
    const data = [
      { day: '2024-04-10T21:59:59Z' },
      { day: '2024-04-11T00:00:00Z' },
      { day: '2024-04-11T21:59:59Z' },
      { day: '2024-04-11T22:00:00Z' },
    ]
    const result = filterData({
      data,
      filters: [
        { field: 'day', dataType, comparator: ComparatorEnum.GREATER_THAN_OR_EQUAL, value: '2024-04-11' },
        { field: 'day', dataType, comparator: ComparatorEnum.LESS_THAN_OR_EQUAL, value: '2024-04-11' },
      ],
      normalizeText,
      useUtc: false,
      timeZone: 'Europe/Prague',
    })

    if (dataType === 'date' || dataType === 'dateSimple') {
      expect(result).toEqual([data[1], data[2]])
    } else {
      expect(result).toEqual(dataType === 'timestamp' ? [data[1]] : [])
    }
  })

  it('keeps dates without a zone and Date objects on their day (T2)', () => {
    // Without a zone and in Auckland the instants fall on 2 January too
    expect(ids({ comparator: ComparatorEnum.EQUAL, value: '2026-01-02', timeZone: 'UTC' })).toEqual([3, 4])
    expect(ids({ comparator: ComparatorEnum.EQUAL, value: '2026-01-02', timeZone: 'Pacific/Auckland' })).toEqual([1, 2, 3, 4])
    expect(ids({ comparator: ComparatorEnum.EQUAL, value: new Date(2026, 0, 2), timeZone: 'UTC' })).toEqual([3, 4])
  })

  it('reads days in the zone the code runs in without a zone', () => {
    expect(ids({ comparator: ComparatorEnum.EQUAL, value: '2026-01-02' })).toEqual([1, 2, 3, 4])
  })

  it('ignores the zone when dates are read in UTC (T3)', () => {
    const inUtc = ids({ comparator: ComparatorEnum.EQUAL, value: '2026-01-02', useUtc: true })

    // `$date` reads an omitted `useUtc` as UTC too
    expect(filterData({
      data: rows,
      filters: [{ field: 'day', comparator: ComparatorEnum.EQUAL, value: '2026-01-02', dataType: 'date' }],
      normalizeText,
      timeZone: 'Pacific/Auckland',
    }).map(row => row.id)).toEqual(inUtc)

    expect(ids({ comparator: ComparatorEnum.EQUAL, value: '2026-01-02', useUtc: true, timeZone: 'Pacific/Auckland' }))
      .toEqual(inUtc)
  })

  it('never matches an invalid instant', () => {
    // A zone suffix makes it an instant; month 13 makes it invalid
    const data = [{ id: 1, day: '2026-13-01T10:00:00Z' }]

    expect(filterData({
      data,
      filters: [{ field: 'day', comparator: ComparatorEnum.EQUAL, value: '2026-01-02', dataType: 'date' }],
      normalizeText,
      useUtc: false,
      timeZone: 'UTC',
    })).toEqual([])
  })
})
