import { computed, toValue } from 'vue'
import { describe, expect, it, vi } from 'vitest'

import { useNumber } from '../app/composables/useNumber'

vi.stubGlobal('computed', computed)
vi.stubGlobal('toValue', toValue)

// pl, es and pt-PT group only from 5 integer digits (`minimumGroupingDigits` 2), so
// reading the separators from a 4-digit sample by part index threw during setup
describe('useNumber separators', () => {
  const expected: Record<string, { decimal: string, group: string }> = {
    'en-US': { decimal: '.', group: ',' },
    'cs-CZ': { decimal: ',', group: ' ' },
    'de': { decimal: ',', group: '.' },
    'pl': { decimal: ',', group: ' ' },
    'es': { decimal: ',', group: '.' },
    'pt-PT': { decimal: ',', group: ' ' },
  }

  it.each(Object.keys(expected))('resolves the %s separators and round-trips a number', localeIso => {
    const { separators, formatNumber, parseNumber } = useNumber({ localeIso })

    expect(separators.value).toEqual({
      decimalSeparator: expected[localeIso]!.decimal,
      thousandSeparator: expected[localeIso]!.group,
    })
    expect(parseNumber(formatNumber(12345.6, { localeIso }))).toBe(12345.6)
    expect(parseNumber(formatNumber(-1234567.89, { localeIso }))).toBe(-1234567.89)
  })
})
