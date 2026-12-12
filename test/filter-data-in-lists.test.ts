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
  it('matches `in` by equality, not by substring', () => {
    expect(ids(ComparatorEnum.IN, 'status', ['Active'])).toEqual([1])
    expect(ids(ComparatorEnum.IN, 'status', 'active')).toEqual([1])
    expect(ids(ComparatorEnum.IN, 'score', ['5'])).toEqual([1])
  })

  it('excludes a row listed in `not.in` or `in.none`', () => {
    expect(ids(ComparatorEnum.NOT_IN, 'status', ['Active', 'x'])).toEqual([2])
    expect(ids(ComparatorEnum.IN_NONE, 'status', ['Active', 'x'])).toEqual([2])
    expect(ids(ComparatorEnum.NOT_IN, 'status', 'inactive')).toEqual([1, 3])
  })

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

  it('keeps zero but excludes missing amounts on both sides of a range', () => {
    const values = [null, undefined, -1, 0, 1, 110001]
    const options = { values, dataType: 'currency' }
    expect(matches({ ...options, comparator: ComparatorEnum.LESS_THAN_OR_EQUAL, value: 110000 })).toEqual([-1, 0, 1])
    expect(matches({ ...options, comparator: ComparatorEnum.GREATER_THAN_OR_EQUAL, value: 0 })).toEqual([0, 1, 110001])
    expect(matches({ ...options, comparator: ComparatorEnum.LESS_THAN, value: 1 })).toEqual([-1, 0])
    expect(matches({ ...options, comparator: ComparatorEnum.GREATER_THAN, value: -1 })).toEqual([0, 1, 110001])
    expect(matches({ ...options, comparator: ComparatorEnum.IS_EMPTY, value: undefined })).toEqual([null, undefined])
  })

  it('compares numbers in a list by value, not by their digits', () => {
    const values = [15, 1.5, 0.15, 150, 5, -5]

    expect(matches({ dataType: 'number', comparator: ComparatorEnum.IN, value: ['15'], values })).toEqual([15])
    expect(matches({ dataType: 'number', comparator: ComparatorEnum.IN, value: ['1.5'], values })).toEqual([1.5])
    expect(matches({ dataType: 'percent', comparator: ComparatorEnum.NOT_IN, value: ['5'], values }))
      .toEqual([15, 1.5, 0.15, 150, -5])
    expect(matches({ dataType: 'numberSimple', comparator: ComparatorEnum.IN, value: [-5], values })).toEqual([-5])
  })

  it('compares every numeric data type in a list by value', () => {
    const values = [15, 1.5, 5, -5, '15', '-5']

    for (const dataType of ['currency', 'currencySimple', 'duration', 'durationSimple', 'decimal', 'percentSimple']) {
      expect(matches({ dataType, comparator: ComparatorEnum.IN, value: ['15'], values })).toEqual([15, '15'])
      expect(matches({ dataType, comparator: ComparatorEnum.NOT_IN, value: ['5'], values }))
        .toEqual([15, 1.5, -5, '15', '-5'])
      expect(matches({ dataType, comparator: ComparatorEnum.IN_NONE, value: [-5], values })).toEqual([15, 1.5, 5, '15'])
    }

    // A number type the app configures (`dataTypeExtend.numberDataTypes`)
    expect(matches({ dataType: 'amount', comparator: ComparatorEnum.IN, value: ['15'], values, numberTypes: ['amount'] }))
      .toEqual([15, '15'])
  })

  it('never reads an empty text as the number 0 in a list', () => {
    // The IN text input turns `1,,2` into ['1', '', '2']
    expect(matches({ dataType: 'number', comparator: ComparatorEnum.IN, value: ['1', '', '2'], values: [0, 1, 3] }))
      .toEqual([1])
    expect(matches({ dataType: 'number', comparator: ComparatorEnum.IN, value: ['0'], values: ['', ' ', 0, null] }))
      .toEqual([0])
    expect(matches({ dataType: 'currency', comparator: ComparatorEnum.NOT_IN, value: [' '], values: [0, 'abc', null] }))
      .toEqual([0, 'abc', null])
    expect(matches({ dataType: 'number', comparator: ComparatorEnum.IN, value: ['abc'], values: ['abc', 0] }))
      .toEqual([])
  })

  it('reads booleans with the same rule as the Table check', () => {
    const values = [true, 1, '1', 'true', false, 0, '0', null, 'yes']

    for (const dataType of ['boolean', 'bool', 'boolSimple']) {
      expect(matches({ dataType, comparator: ComparatorEnum.EQUAL, value: true, values }))
        .toEqual([true, 1, '1', 'true'])
      expect(matches({ dataType, comparator: ComparatorEnum.IS, value: 'false', values })).toEqual([false, 0, '0'])
      expect(matches({ dataType, comparator: ComparatorEnum.IN, value: ['0'], values })).toEqual([false, 0, '0'])
      expect(matches({ dataType, comparator: ComparatorEnum.IN, value: ['null'], values })).toEqual([null])
      expect(matches({ dataType, comparator: ComparatorEnum.NOT_IN, value: ['true'], values }))
        .toEqual([false, 0, '0', null, 'yes'])
    }
  })

  it('compares dates in a list by day', () => {
    const values = ['2026-03-01T10:00:00', '2026-03-02T00:00:00', null]

    expect(matches({ dataType: 'date', comparator: ComparatorEnum.IN, value: ['2026-03-01'], values }))
      .toEqual(['2026-03-01T10:00:00'])
    expect(matches({ dataType: 'date', comparator: ComparatorEnum.NOT_IN, value: ['2026-03-01'], values }))
      .toEqual(['2026-03-02T00:00:00', null])
  })

  it('never matches an unparseable boolean in a list', () => {
    expect(matches({ dataType: 'boolean', comparator: ComparatorEnum.IN, value: ['maybe'], values: ['yes', null] }))
      .toEqual([])
  })

  it('never matches an unparseable boolean with an equality comparator', () => {
    const values = ['yes', '', 2, true, null]

    for (const comparator of [ComparatorEnum.EQUAL, ComparatorEnum.IS]) {
      expect(matches({ dataType: 'boolean', comparator, value: 'maybe', values })).toEqual([])
      expect(matches({ dataType: 'bool', comparator, value: '', values })).toEqual([])
    }

    for (const comparator of [ComparatorEnum.NOT_EQUAL, ComparatorEnum.NOT_IS]) {
      expect(matches({ dataType: 'boolean', comparator, value: 'maybe', values })).toEqual(values)
      expect(matches({ dataType: 'boolean', comparator, value: true, values })).toEqual(['yes', '', 2, null])
    }
  })

  it('compares numbers with `eq` by the same rule as the list comparators (E1)', () => {
    const values = [15, '15', 1.5, 0, '', ' ', 'abc', null]

    for (const dataType of ['number', 'currency', 'durationSimple', 'decimal']) {
      expect(matches({ dataType, comparator: ComparatorEnum.EQUAL, value: '15', values })).toEqual([15, '15'])
      expect(matches({ dataType, comparator: ComparatorEnum.EQUAL, value: 0, values })).toEqual([0])
      expect(matches({ dataType, comparator: ComparatorEnum.EQUAL, value: '', values })).toEqual([])
      expect(matches({ dataType, comparator: ComparatorEnum.EQUAL, value: 'abc', values })).toEqual([])
      expect(matches({ dataType, comparator: ComparatorEnum.NOT_EQUAL, value: '15', values }))
        .toEqual([1.5, 0, '', ' ', 'abc', null])
    }

    expect(matches({ dataType: 'amount', comparator: ComparatorEnum.EQUAL, value: '15', values, numberTypes: ['amount'] }))
      .toEqual([15, '15'])
  })

  it('counts only a missing number as empty', () => {
    const values = [0, '', 'abc', null, undefined]

    for (const dataType of ['number', 'currency']) {
      expect(matches({ dataType, comparator: ComparatorEnum.IS_EMPTY, value: undefined, values })).toEqual([null, undefined])
      expect(matches({ dataType, comparator: ComparatorEnum.NOT_IS_EMPTY, value: undefined, values })).toEqual([0, '', 'abc'])
    }
  })

  it('tests the written text of a number with the text comparators', () => {
    const values = ['1.50', '2.05', 150]

    expect(matches({ dataType: 'decimal', comparator: ComparatorEnum.CONTAINS, value: '50', values })).toEqual(['1.50', 150])
    expect(matches({ dataType: 'decimal', comparator: ComparatorEnum.ENDS_WITH, value: '0', values })).toEqual(['1.50', 150])
  })

  it('reads a zero as the text 0 with the text comparators', () => {
    const values = [0, 10, 5, null]

    expect(matches({ dataType: 'number', comparator: ComparatorEnum.CONTAINS, value: '0', values })).toEqual([0, 10])
    // A zero typed in a number field is the text 0, not an empty text that every row contains
    expect(matches({ dataType: 'currency', comparator: ComparatorEnum.CONTAINS, value: 0, values })).toEqual([0, 10])
    expect(matches({ dataType: 'number', comparator: ComparatorEnum.STARTS_WITH, value: 0, values })).toEqual([0])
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
