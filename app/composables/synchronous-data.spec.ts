import { describe, expect, it } from 'vitest'
import { useSorting } from './useSorting'
import { useSearching } from './useSearching'

describe('synchronous data initialization and existing async contracts', () => {
  it('sorts groups and formatted values stably without mutating source rows', async () => {
    const rows = [
      { id: 1, group: 'b', value: 2 },
      { id: 2, group: 'a', value: 1 },
      { id: 3, group: 'a', value: 3 },
      { id: 4, group: 'a', value: 3 },
    ]
    const source = [...rows]
    const columns = [{ name: 'value', field: 'value' as const, sort: 'desc' as const }]
    const groups = [{ name: 'group', field: 'group' as const, sort: 'asc' as const }]
    const { sortData, sortDataSync } = useSorting()
    const result = sortDataSync({ rowsRef: rows, columnsRef: columns, groupsRef: groups })
    expect(result.map(row => row.id)).toEqual([3, 4, 2, 1])
    expect(rows).toEqual(source)
    expect(result[0]).toBe(rows[2])
    const asyncResult = sortData(rows, columns, groups)
    expect(asyncResult).toBeInstanceOf(Promise)
    expect(await asyncResult).toEqual(result)
  })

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

  it('supports suffix and inverse suffix searches on both APIs', () => {
    const { createSearchIndex, searchDataSync } = useSearching()
    const rowsRef = [{ label: 'Alpha' }, { label: 'Beta' }]
    for (const fuseSearchToken of ['$', '!$'] as const) {
      const source = { rowsRef, fuseSearchToken, fuseOptions: { keys: ['label'], useExtendedSearch: true } }
      const expected = [rowsRef[fuseSearchToken === '$' ? 0 : 1]]
      expect(createSearchIndex(source).query('ha').map(hit => hit.item)).toEqual(expected)
      expect(searchDataSync({ ...source, searchRef: 'ha' }).map(hit => hit.item)).toEqual(expected)
    }
  })

  it('detects an exact normalized value without exposing disabled match metadata', () => {
    const { createSearchIndex, searchDataSync } = useSearching()
    const source = {
      rowsRef: [{ labels: ['Praha', '1,000'] }],
      normalizeFnc: (value: string) => value.toLowerCase(),
      fuseOptions: { keys: ['labels'], threshold: 0 },
    }
    const extra = { hasExactMatch: false }
    const hit = searchDataSync({ ...source, searchRef: 'praha', _extra: extra })[0]
    expect(hit?.matches).toBeUndefined()
    expect(extra.hasExactMatch).toBe(true)
    const index = createSearchIndex({ ...source, fuseOptions: { ...source.fuseOptions, includeMatches: false } })
    index.query('pra', extra)
    expect(extra.hasExactMatch).toBe(false)
    expect(index.query('1,000', extra)).toHaveLength(1)
    expect(extra.hasExactMatch).toBe(true)
    index.query('', extra)
    expect(extra.hasExactMatch).toBe(false)
  })

  it('indexes dotted and flat fields separately and preserves their match keys', () => {
    const row = { address: { city: 'Praha' }, addresscity: 'Brno' }
    const { searchDataSync } = useSearching()
    const keys = ['address.city', 'addresscity']
    for (const [searchRef, key] of [['Praha', 'address.city'], ['Brno', 'addresscity']] as const) {
      const result = searchDataSync({
        rowsRef: [row],
        searchRef,
        fuseOptions: { keys, includeMatches: true, threshold: 0 },
      })

      expect(result).toHaveLength(1)
      expect(result[0]?.item).toBe(row)
      expect(result[0]?.matches).toMatchObject([{ key }])
    }
  })

  it('indexes formatted columns and weighted path keys without changing caller options', () => {
    const { searchDataSync } = useSearching()
    const options = { keys: ['formatted', { name: ['ref', 'name'], weight: 2 }], threshold: 0 }
    const payload = {
      rowsRef: [{ amount: 1000, ref: { name: 'Praha' } }],
      columnsRef: [{ name: 'formatted', field: 'amount', format: (_row: IItem, value: number) => `CZK ${value}` }],
      fuseOptions: options,
    }
    expect(searchDataSync({ ...payload, searchRef: 'CZK 1000' })).toHaveLength(1)
    expect(searchDataSync({ ...payload, searchRef: 'praha' })).toHaveLength(1)
    expect(options.keys).toEqual(['formatted', { name: ['ref', 'name'], weight: 2 }])
  })

  it('searches before the first render while preserving row identity and async results', async () => {
    const rows = [{ id: 1, label: 'Alpha' }, { id: 2, label: 'Beta' }, { id: 3, label: 'Alphabet' }]
    const payload = {
      rowsRef: rows,
      searchRef: '^al',
      fuseOptions: { keys: ['label'], useExtendedSearch: true },
    }
    const { searchData, searchDataSync } = useSearching()
    const result = searchDataSync(payload)
    expect(result.map(hit => hit.item.id)).toEqual([1, 3])
    expect(result[0]?.item).toBe(rows[0])
    expect(result[1]?.item).toBe(rows[2])
    const asyncResult = searchData(payload)
    expect(asyncResult).toBeInstanceOf(Promise)
    expect(await asyncResult).toEqual(result)
    expect(rows.map(row => row.id)).toEqual([1, 2, 3])
  })
})
