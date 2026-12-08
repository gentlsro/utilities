import { isNil } from '../shared/utils/object-path'
import { describe, expect, it, vi } from 'vitest'
import { ComparatorEnum } from '$comparatorEnum'

import { parseValue } from '../app/utils/parse-value'
import { useFiltering } from '../app/composables/useFiltering'

vi.stubGlobal('isNil', isNil)
vi.stubGlobal('useRuntimeConfig', () => ({ public: { useUtc: false } }))

/**
 * `parseValue` (URL and predefined Table filters) and `useFiltering().handleFilter`
 * read booleans with the same rule as `filterData` and the Table's check.
 * Failure modes:
 *  B1 `bool` and `boolSimple` were left as text, so `'true'` stayed a string;
 *  B2 `1`, `'1'` and `'0'` were read as no value, so a row showing "Yes" failed "is true";
 *  B3 `handleFilter` kept its own copy of the comparison: two unparseable booleans
 *     were equal there, and `in` was a substring test (`Inactive` was in `[Active]`).
 */
describe('parseValue booleans', () => {
  it('reads every boolean data type with the Table check rule', () => {
    for (const dataType of ['boolean', 'booleanSimple', 'bool', 'boolSimple'] as const) {
      expect(parseValue('true', dataType)).toBe(true)
      expect(parseValue(' FALSE ', dataType)).toBe(false)
      expect(parseValue(1, dataType)).toBe(true)
      expect(parseValue('0', dataType)).toBe(false)
      expect(parseValue('null', dataType)).toBeNull()
      expect(parseValue('yes', dataType)).toBeUndefined()
    }
  })
})

describe('useFiltering().handleFilter', () => {
  const values = [true, 1, '1', 'true', ' FALSE ', 0, '0', null, 'null', 'yes', '']

  it('reads booleans with the parseValue rule', () => {
    const { handleFilter } = useFiltering()

    for (const dataType of ['boolean', 'booleanSimple', 'bool', 'boolSimple'] as const) {
      for (const value of values) {
        const parsed = parseValue(value, dataType)

        expect(handleFilter(ComparatorEnum.IS, value, true, dataType)).toBe(parsed === true)
        expect(handleFilter(ComparatorEnum.IS, value, 'false', dataType)).toBe(parsed === false)
        expect(handleFilter(ComparatorEnum.IS, value, 'null', dataType)).toBe(parsed === null)
      }

      // B3: an unparseable boolean equals nothing, not even another one
      expect(handleFilter(ComparatorEnum.IS, 'yes', 'maybe', dataType)).toBe(false)
      expect(handleFilter(ComparatorEnum.NOT_IS, 'yes', 'maybe', dataType)).toBe(true)
    }
  })

  it('compares list values whole, as filterData does (B3)', () => {
    const { handleFilter } = useFiltering()

    expect(handleFilter(ComparatorEnum.IN, 'Inactive', ['Active'], 'string')).toBe(false)
    expect(handleFilter(ComparatorEnum.IN, 'active', ['Active', 'x'], 'string')).toBe(true)
    expect(handleFilter(ComparatorEnum.NOT_IN, 'x', ['Active', 'x'], 'string')).toBe(false)
    expect(handleFilter(ComparatorEnum.IN, 1.5, ['15'], 'currency')).toBe(false)
  })
})
