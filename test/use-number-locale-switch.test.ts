import { describe, expect, it, vi } from 'vitest'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'

import { useNumber } from '../app/composables/useNumber'

const { localeCode } = vi.hoisted(() => ({ localeCode: { value: 'en-US' } }))

mockNuxtImport('useLocale', () => {
  return () => ({ currentLocaleCode: localeCode })
})

// A component calls `useNumber()` once in setup and keeps its functions while it lives,
// so the functions must use the locale that is current when they are called
describe('useNumber after a locale switch', () => {
  it('formats and parses in the current locale', () => {
    const { formatNumber, parseNumber, separators } = useNumber()

    localeCode.value = 'en-US'
    expect(formatNumber(1234.5)).toBe('1,234.5')
    expect(parseNumber('1,234.5')).toBe(1234.5)

    localeCode.value = 'cs-CZ'
    expect(formatNumber(1234.5)).toBe('1 234,5')
    expect(parseNumber('1 234,5')).toBe(1234.5)
    expect(separators.value.decimalSeparator).toBe(',')
  })
})
