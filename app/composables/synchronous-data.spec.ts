import { describe, expect, it } from 'vitest'
import { useSearching } from './useSearching'

describe('synchronous data initialization and existing async contracts', () => {
  it('reuses a lazy search index until a searchable value or the source changes', () => {
    const rows = ref([{ name: 'Praha' }, { name: 'Brno' }])
    let reads = 0
    const index = useSearching().createSearchIndex({
      rowsRef: rows,
      columnsRef: [{
        name: 'name',
        field: 'name',
        format: (row: IItem) => {
          reads++

          return row.name
        },
      }],
      fuseOptions: { keys: ['name'], threshold: 0 },
    })

    expect(index.query('')).toHaveLength(2)
    expect(reads).toBe(0)
    expect(index.query('praha')[0]?.item).toBe(rows.value[0])
    expect(index.query('brno')[0]?.item).toBe(rows.value[1])
    expect(reads).toBe(2)
    rows.value[0]!.name = 'Ostrava'
    expect(index.query('praha')).toHaveLength(0)
    expect(index.query('ostrava')[0]?.item).toBe(rows.value[0])
    rows.value = [{ name: 'Liberec' }]
    expect(index.query('liberec')[0]?.item).toBe(rows.value[0])
  })
})
