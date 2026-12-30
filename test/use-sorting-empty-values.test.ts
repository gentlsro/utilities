import { toValue } from 'vue'
import { expect, it, vi } from 'vitest'

import { useSorting } from '../app/composables/useSorting'

vi.stubGlobal('toValue', toValue)

const values = [3, null, 1, undefined, 2, '', 10]

it.each([
  ['asc', [1, 2, 3, 10]],
  ['desc', [10, 3, 2, 1]],
] as const)('sorts %s with empty values last, in their order', (direction, filled) => {
  const { sortDataSync } = useSorting()
  const rows = values.map(value => ({ value }))
  const sorted = sortDataSync({ rowsRef: rows, columnsRef: [{ field: 'value', direction }] as any })

  expect(sorted.map(row => row.value)).toEqual([...filled, null, undefined, ''])
})

it('sorts by the next column among empty values', () => {
  const { sortDataSync } = useSorting()
  const rows = [{ a: null, b: 2 }, { a: 1, b: 9 }, { a: undefined, b: 1 }]
  const sorted = sortDataSync({ rowsRef: rows, columnsRef: [{ field: 'a', direction: 'desc' }, { field: 'b', direction: 'asc' }] as any })

  expect(sorted.map(row => row.b)).toEqual([9, 1, 2])
})
