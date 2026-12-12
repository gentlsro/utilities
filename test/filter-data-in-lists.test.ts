import { describe, expect, it } from 'vitest'
import { ComparatorEnum } from '$comparatorEnum'

import { filterData } from '../app/functions/filter-data'
import { normalizeText } from '../shared/utils/normalize-text'

/**
 * List comparators compare whole values. Failure modes:
 *  L1 `in` was a substring test, so `Inactive` matched `in [Active]` (and 15 matched `in [5]`);
 *  L2 `not.in` ORed its per-item results, so `x` passed `not.in [a, x]`;
 *  L3 `in.none` compared the row with the whole list at once, so `x` passed `in.none [a, x]`;
 *  L4 an array row value must still match `in` when one of its items is listed;
 *  E1 `eq` read numbers with `Number()`, only for number and percent, so `''`
 *     equalled 0 and an app-extended or currency `'15'` did not equal 15.
 */
const rows = [
  { id: 1, status: 'Active', score: 5, tags: ['red', 'blue'] },
  { id: 2, status: 'Inactive', score: 15, tags: ['blue'] },
  { id: 3, status: 'x', score: 50, tags: [] },
]

function ids(comparator: ComparatorEnum, field: 'status' | 'score' | 'tags', value: unknown) {
  const dataType = { status: 'string', score: 'number', tags: undefined }[field] as 'string' | 'number' | undefined

  return filterData({
    data: rows,
    filters: [{ field, comparator, value, dataType }],
    normalizeText,
    dateTypes: ['date', 'datetime'],
  }).map(row => row.id)
}

describe('filterData list comparators', () => {
  it('matches array row values by their items', () => {
    expect(ids(ComparatorEnum.IN, 'tags', ['red'])).toEqual([1])
    expect(ids(ComparatorEnum.IN, 'tags', ['blue', 'green'])).toEqual([1, 2])
    expect(ids(ComparatorEnum.NOT_IN, 'tags', ['red'])).toEqual([2, 3])
    expect(ids(ComparatorEnum.IN_NONE, 'tags', ['blue'])).toEqual([3])
    expect(ids(ComparatorEnum.IN_EVERY, 'tags', ['blue', 'red'])).toEqual([1])
  })
})

describe('filterData typed values', () => {
  function matches(options: {
    dataType: string
    comparator: ComparatorEnum
    value: unknown
    values: unknown[]
    numberTypes?: string[]
  }) {
    const data = options.values.map((value, idx) => ({ id: idx, value }))

    return filterData({
      data,
      filters: [{ field: 'value', comparator: options.comparator, value: options.value, dataType: options.dataType as any }],
      normalizeText,
      dateTypes: ['date', 'datetime'],
      numberTypes: options.numberTypes as any,
    }).map(row => row.value)
  }

  it('never matches an unparseable boolean in a list', () => {
    expect(matches({ dataType: 'boolean', comparator: ComparatorEnum.IN, value: ['maybe'], values: ['yes', null] }))
      .toEqual([])
  })

  it('compares `in.every` lists item by item for typed values', () => {
    const lists = [[10, 20], ['20', '10'], [10], [10, 20, 30], null]

    for (const dataType of ['number', 'currency', 'decimal', 'durationSimple']) {
      expect(matches({ dataType, comparator: ComparatorEnum.IN_EVERY, value: ['10', 20], values: lists }))
        .toEqual([[10, 20], ['20', '10']])
    }

    const days = [['2026-03-01T10:00:00', '2026-03-02'], ['2026-03-02'], 'x']

    expect(matches({ dataType: 'date', comparator: ComparatorEnum.IN_EVERY, value: ['2026-03-02', '2026-03-01'], values: days }))
      .toEqual([['2026-03-01T10:00:00', '2026-03-02']])
  })
})
