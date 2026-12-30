import { describe, expect, it } from 'vitest'
import { ComparatorEnum } from '$comparatorEnum'

import { filterData } from '../app/functions/filter-data'
import { normalizeText } from '../shared/utils/normalize-text'

const { CONTAINS, NOT_CONTAINS, STARTS_WITH, ENDS_WITH, EQUAL, NOT_EQUAL, IN, IS_EMPTY, LIKE, NOT_LIKE } = ComparatorEnum

function find(cells: unknown[], comparator: ComparatorEnum, value: unknown, options: { dataType?: string, transliterate?: boolean } = {}) {
  const { dataType = 'string', transliterate } = options

  return filterData({
    data: cells.map((name, id) => ({ id, name })),
    filters: [{ field: 'name', comparator, value, dataType } as any],
    normalizeText,
    transliterate,
  }).map(row => row.name)
}

describe('like', () => {
  const codes = ['10% off', '100 off', 'a_b', 'ab', 'Příjem', '', null]

  it('reads % as any text and _ as one character, over the whole value', () => {
    expect(find(codes, LIKE, '10%')).toEqual(['10% off', '100 off'])
    expect(find(codes, LIKE, '%OFF')).toEqual(['10% off', '100 off'])
    expect(find(codes, LIKE, 'a_b')).toEqual(['a_b'])
    expect(find(codes, LIKE, 'b')).toEqual([])
    expect(find(codes, LIKE, 'AB')).toEqual(['ab'])
    expect(find(codes, LIKE, '%')).toEqual(codes.slice(0, -1))
  })

  it('reads an escaped wildcard and other punctuation literally', () => {
    expect(find(codes, LIKE, '10\\%%')).toEqual(['10% off'])
    expect(find(['a.b', 'axb', '(a|b)'], LIKE, 'a.b')).toEqual(['a.b'])
    expect(find(['a.b', '(a|b)'], LIKE, '(a|b)')).toEqual(['(a|b)'])
    expect(find(['a\\', 'a'], LIKE, 'a\\')).toEqual(['a\\'])
  })

  it('ignores case and diacritics, with transliteration as well', () => {
    expect(find(codes, LIKE, 'pri%')).toEqual(['Příjem'])
    expect(find(['Příjem', 'Београд'], LIKE, 'příj%', { transliterate: true })).toEqual(['Příjem'])
    expect(find(['Београд'], LIKE, 'beo%', { transliterate: true })).toEqual(['Београд'])
  })

  it('leaves out with not like exactly what like finds', () => {
    expect(find(codes, NOT_LIKE, '%off')).toEqual(['a_b', 'ab', 'Příjem', '', null])
  })

  it('reads a decimal as it is written', () => {
    expect(find(['1.50', '15'], LIKE, '1.%', { dataType: 'decimal' })).toEqual(['1.50'])
  })
})

describe('text of any script and punctuation', () => {
  it('filters by letters that are not latin', () => {
    const names = ['Москва', 'Київ', 'Αθήνα', '東京', 'Praha', '']

    expect(find(names, CONTAINS, 'моск')).toEqual(['Москва'])
    expect(find(names, STARTS_WITH, 'αθη')).toEqual(['Αθήνα'])
    expect(find(names, EQUAL, '東京')).toEqual(['東京'])
    expect(find(names, IN, ['Київ', '東京'])).toEqual(['Київ', '東京'])
    expect(find(names, IS_EMPTY, undefined)).toEqual([''])
  })

  it('looks for punctuation as it is written instead of matching every row', () => {
    const cells = ['+420', '50%', 'abc', '%', '-']

    expect(find(cells, CONTAINS, '%')).toEqual(['50%', '%'])
    expect(find(cells, NOT_CONTAINS, '%')).toEqual(['+420', 'abc', '-'])
    expect(find(cells, STARTS_WITH, '+')).toEqual(['+420'])
    expect(find(cells, ENDS_WITH, '%')).toEqual(['50%', '%'])
    expect(find(cells, EQUAL, '%')).toEqual(['%'])
    expect(find(cells, NOT_EQUAL, '%')).toEqual(['+420', '50%', 'abc', '-'])
    expect(find(cells, IN, ['-'])).toEqual(['-'])
    expect(find(cells, IS_EMPTY, undefined)).toEqual([])
  })
})
