import Fuse from 'fuse.js'
import type { FuseOptionKey, FuseResult } from 'fuse.js'

// Types
import type { IItem } from '../../shared/types/item.type'

// Functions
import { useText } from './useText'
import { transliterate } from '../utils/transliterate'

export function removeDots(str: string) {
  return str.replace(/\./g, '')
}

export function removeCommas(str: string) {
  if (typeof str === 'string') {
    return str.replace(/,/g, '')
  }

  return str
}

type SearchSource<T extends IItem> = {
  rowsRef: MaybeRefOrGetter<T[]>
  columnsRef?: MaybeRefOrGetter<IItem[]>
  fuseOptions: IFuseOptions
  normalizeFnc?: (val: string) => string
  fuseSearchToken?: "'" | '=' | '!' | '^' | '!^' | '$' | '!$'
}

type SearchRequest<T extends IItem> = SearchSource<T> & {
  searchRef?: MaybeRefOrGetter<string>
  /** @deprecated Ignored. Both search APIs run on the calling thread. */
  useWorker?: boolean
  _extra?: { hasExactMatch?: boolean }
}

export function useSearching() {
  const rC = useRuntimeConfig()
  const { normalizeText } = useText()

  const normalizeTransliterated = (text: string) => normalizeText(transliterate(text, { returnUnmatched: true }))

  function normalizer(custom?: (value: string) => string) {
    return custom ?? (rC.public.transliterate ? normalizeTransliterated : normalizeText)
  }

  function buildIndex<T extends IItem>(payload: SearchSource<T>) {
    const { fuseOptions } = payload
    const normalizeFnc = normalizer(payload.normalizeFnc)
    // Index the source records directly. Removing dots to build a flat copy made
    // "address.city" overwrite "addresscity" and changed the keys in match metadata.
    const columns = toValue(payload.columnsRef)
    const normalizeValue = (value: unknown) => normalizeFnc(removeCommas(String(value ?? '')))
    const keys = fuseOptions.keys.map((key: FuseOptionKey<T> | ((row: T) => string), index) => {
      if (typeof key === 'function') {
        return { name: `_${index}`, getFn: (row: T) => normalizeValue(key(row)) }
      }

      const option = typeof key === 'string' || Array.isArray(key) ? { name: key } : key
      const column = columns?.find(col => col.name === option.name)

      return {
        ...option,
        getFn(row: T) {
          if (column) {
            const value = get(row, column.field)

            return normalizeValue(column.format ? column.format(row, value) : value)
          }

          const value = option.getFn
            ? option.getFn(row)
            : fuseOptions.getFn
              ? fuseOptions.getFn(row, option.name)
              : get(row, option.name)

          return Array.isArray(value) ? value.map(normalizeValue) : normalizeValue(value)
        },
      }
    })

    return new Fuse(toValue(payload.rowsRef), { threshold: 0.4, ...fuseOptions, keys, includeScore: true })
  }

  function query<T extends IItem>(source: SearchRequest<T>, text: string, index: () => Fuse<T>): FuseResult<T>[] {
    const { fuseOptions, fuseSearchToken } = source
    const normalize = normalizer(source.normalizeFnc)
    const search = normalize(removeCommas(text))
    if (!search) {
      if (source._extra) {
        source._extra.hasExactMatch = false
      }

      return toValue(source.rowsRef).map((item, refIndex) => ({ item, refIndex }))
    }

    let pattern = search
    if (fuseOptions.useExtendedSearch && fuseSearchToken) {
      // Fuse places the suffix operator after the quoted term, even when inverted.
      pattern = fuseSearchToken.endsWith('$')
        ? `${fuseSearchToken === '!$' ? '!' : ''}"${search}"$`
        : `${fuseSearchToken}"${search}"`
    }

    const fuse = index()
    const result = fuse.search(pattern)
    if (source._extra) {
      // Read the normalized values already in the index. This also covers array
      // fields without enabling match offsets or re-running consumer formatters.
      const records = fuse.getIndex().records
      source._extra.hasExactMatch = result.some(({ matches, refIndex }) => {
        if (matches) {
          return matches.some(match => match.value === search)
        }

        const fields = records[refIndex]?.$

        return fields && Object.values(fields).some(field => Array.isArray(field)
          ? field.some(entry => entry.v === search)
          : field.v === search)
      })
    }

    return result
  }

  /** Reuse one lazy index across queries. Supply reactive rows or replace the array in a shallow ref. */
  function createSearchIndex<T extends IItem>(source: SearchSource<T>) {
    const index = computed(() => buildIndex(source))

    return {
      query(text: string, extra?: SearchRequest<T>['_extra']) {
        return query(extra ? { ...source, _extra: extra } : source, text, () => index.value)
      },
    }
  }

  function searchDataSync<T extends IItem>(payload: SearchRequest<T>): FuseResult<T>[] {
    const text = toValue(payload.searchRef) ?? ''

    return query(payload, text, () => buildIndex(payload))
  }

  // Preserve the asynchronous public API for existing consumers.
  const searchData = async <T extends IItem>(
    payload: SearchRequest<T>,
  ): Promise<FuseResult<T>[]> => searchDataSync(payload)

  return {
    createSearchIndex,
    searchData,
    searchDataSync,
  }
}
