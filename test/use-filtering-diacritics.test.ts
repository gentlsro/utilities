import { beforeEach, describe, expect, it } from 'vitest'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { ComparatorEnum } from '$comparatorEnum'

import { useFiltering } from '../app/composables/useFiltering'
import { transliterate, transliterateText } from '../app/utils/transliterate'

const config = { public: { transliterate: true, useUtc: false } }

mockNuxtImport('useRuntimeConfig', original => (...args: any[]) => {
  const runtimeConfig = (original as any)(...args)

  return { ...runtimeConfig, public: { ...runtimeConfig.public, ...config.public } }
})

/**
 * Whether a cell passes the filter, in both filter implementations
 */
function matches(comparator: ComparatorEnum, cell: any, value: any, dataType: any = 'string') {
  const { filterData, handleFilter } = useFiltering()
  const isInData = filterData([{ id: 1, name: cell }], [{ field: 'name', comparator, value, dataType } as any]).length === 1

  if (!Array.isArray(value)) {
    expect(handleFilter(comparator, cell, value, dataType)).toBe(isInData)
  }

  return isInData
}

const { CONTAINS, NOT_CONTAINS, STARTS_WITH, NOT_STARTS_WITH, ENDS_WITH, NOT_ENDS_WITH, EQUAL, NOT_EQUAL, IN, NOT_IN, IS_EMPTY, NOT_IS_EMPTY } = ComparatorEnum

describe.each([true, false])('filtering text with diacritics (transliterate: %s)', isTransliterated => {
  beforeEach(() => {
    config.public.transliterate = isTransliterated
  })

  it.each([
    [CONTAINS, NOT_CONTAINS, 'rije'],
    [STARTS_WITH, NOT_STARTS_WITH, 'prij'],
    [ENDS_WITH, NOT_ENDS_WITH, 'jem'],
    [EQUAL, NOT_EQUAL, 'prijem'],
    [IN, NOT_IN, 'prijem'],
  ])('%s and %s find a letter by its base letter', (comparator, comparatorNot, value) => {
    for (const [cell, filter] of [['Příjem', value], ['PŘÍJEM', value], ['prijem', value.replace('r', 'ř')]] as const) {
      expect(matches(comparator, cell, filter)).toBe(true)
      expect(matches(comparatorNot, cell, filter)).toBe(false)
    }

    expect(matches(comparator, 'Výdej', value)).toBe(false)
    expect(matches(comparatorNot, 'Výdej', value)).toBe(true)
  })

  it('keeps every Czech and Slovak letter', () => {
    expect(matches(EQUAL, 'Žluťoučký kůň úpěl ďábelské ódy', 'zlutoucky kun upel dabelske ody')).toBe(true)
    expect(matches(EQUAL, 'ľalia, stĺp, vŕba, mäso, môj', 'lalia stlp vrba maso moj')).toBe(true)
  })

  it('matches composed and decomposed letters', () => {
    expect(matches(EQUAL, 'příjem'.normalize('NFD'), 'příjem'.normalize('NFC'))).toBe(true)
  })

  it('matches any of the values, whole', () => {
    expect(matches(IN, 'Příjem', ['vydej', 'prijem'])).toBe(true)
    expect(matches(NOT_IN, 'Příjem', ['vydej', 'prijem'])).toBe(false)
    expect(matches(IN, 'Příjem', ['pri'])).toBe(false)
    expect(matches(IN, 'Převod', ['vydej', 'prijem'])).toBe(false)
  })

  it('tells empty values from text', () => {
    for (const empty of [null, undefined, '']) {
      expect(matches(IS_EMPTY, empty, undefined)).toBe(true)
      expect(matches(NOT_IS_EMPTY, empty, undefined)).toBe(false)
      expect(matches(CONTAINS, empty, 'a')).toBe(false)
    }

    expect(matches(IS_EMPTY, 'ř', undefined)).toBe(false)
    expect(matches(CONTAINS, 'Příjem', '')).toBe(true)
  })

  it('matches a number in a text column', () => {
    expect(matches(CONTAINS, 1234, '23')).toBe(true)
  })

  it('ignores punctuation', () => {
    expect(matches(EQUAL, 'a-b@c.cz', 'abccz')).toBe(true)
  })
})

describe('filtering across scripts', () => {
  it('matches Cyrillic and latin both ways', () => {
    config.public.transliterate = true

    for (const [cyrillic, latin] of [['Београд', 'beograd'], ['Ђорђе', 'đorđe'], ['Љубљана', 'ljubljana'], ['Шећер', 'šećer'], ['Његош', 'NJEGOŠ']] as const) {
      expect(matches(EQUAL, cyrillic, latin)).toBe(true)
      expect(matches(EQUAL, latin, cyrillic)).toBe(true)
      expect(matches(CONTAINS, `Příjem ${cyrillic}`, `prijem ${latin}`)).toBe(true)
    }

    expect(matches(EQUAL, 'Đorđe', 'djordje')).toBe(true)
    expect(matches(EQUAL, 'čaša', 'casa')).toBe(true)
  })

  it('does not match them without `transliterate`', () => {
    config.public.transliterate = false

    expect(matches(EQUAL, 'Београд', 'beograd')).toBe(false)
  })
})

describe('transliterateText', () => {
  it('returns the same text when applied twice, as the filters do', () => {
    for (const text of ['Příjem', 'Ђорђе', 'a-b@c.cz', 'ß ø']) {
      expect(transliterateText(transliterateText(text))).toBe(transliterateText(text))
    }
  })

  it('leaves `transliterate` itself unchanged', () => {
    expect(transliterate('Příjem')).toBe('pjem')
    expect(transliterate('Příjem', { returnUnmatched: true, lowerCase: false })).toBe('Příjem')
  })
})
