// Regex
import { stringToFloat } from '../../shared/regex/string-to-float.regex'

// Functions
import { getNumberFormat } from '../functions/intl-formatters'

// Enums
import { SummaryEnum } from '../enums/summary.enum'

/**
 * Escapes special regex characters in a string
 */
function escapeRegExp(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export type INumberOptions = {
  localeIso?: string
  intlOptions?: Intl.NumberFormatOptions
}

const defaultIntlOptions: Intl.NumberFormatOptions = {
  maximumFractionDigits: 2,
  useGrouping: true,
}

// Every parse resolves the separators, so they are kept per locale
const separatorsByLocale = new Map<string, { thousandSeparator: string, decimalSeparator: string }>()

function getSeparators(localeRef?: MaybeRefOrGetter<string>) {
  const locale = toValue(localeRef)
  let separators = separatorsByLocale.get(locale ?? '')

  if (!separators) {
    // Some locales (pl, es, pt-PT) group only from 5 integer digits, so the
    // parts are found by type on a number that every grouping locale groups
    const parts = getNumberFormat(locale, { useGrouping: true }).formatToParts(12345.6)

    separators = {
      thousandSeparator: parts.find(part => part.type === 'group')?.value ?? '',
      decimalSeparator: parts.find(part => part.type === 'decimal')?.value ?? '.',
    }

    separatorsByLocale.set(locale ?? '', separators)
  }

  return separators
}

/**
 * @param getLocale read on every call, so the functions follow a locale switch
 */
function createNumberUtils(getLocale: () => string | undefined) {
  /**
   * Parses a number from a string
   *
   * Respects locale (thousand separator, decimal separator)
   */
  const parseNumber = (value?: string | number | null) => {
    const val = String(value)
    if (!val) {
      return 0
    }

    const separators = getSeparators(getLocale())
    let result = val
      .replace(new RegExp(escapeRegExp(separators.thousandSeparator), 'g'), '')
      .replace(new RegExp(escapeRegExp(separators.decimalSeparator)), '.')

    if (separators.thousandSeparator.charCodeAt(0) === 160) {
      result = result.replace(/ /g, '')
    }
    result = stringToFloat(result) || '0'

    return Number.isNaN(+result) ? 0 : +result
  }

  /**
   * Formats a number to a locale-aware string
   */
  const formatNumber = (
    valueRef?: MaybeRefOrGetter<number | string | null>,
    options: INumberOptions = {},
  ) => {
    const value = toValue(valueRef)

    if (value === null || value === undefined) {
      return ''
    }

    const usedLocale = options.localeIso || getLocale()
    const usedIntlOptions = options.intlOptions || defaultIntlOptions

    if (typeof value === 'string') {
      return getNumberFormat(usedLocale, usedIntlOptions).format(parseNumber(value))
    }

    return getNumberFormat(usedLocale, usedIntlOptions).format(+value)
  }

  /**
   * Formats currency
   */
  function formatCurrency(
    valueRef?: MaybeRefOrGetter<number | string | null>,
    currency?: string,
    options: INumberOptions = {},
  ) {
    const value = toValue(valueRef)

    if (value === null || value === undefined) {
      return ''
    }

    const formattedNumber = formatNumber(value, {
      ...options,
      intlOptions: {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      },
    })

    return currency ? `${formattedNumber} ${currency}` : formattedNumber
  }

  /**
   * Formats bytes into more readable format
   */
  function formatBytes(bytes: number): string {
    if (bytes === 0) {
      return '0 B'
    }

    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB']

    const i = Math.floor(Math.log(bytes) / Math.log(k))

    return `${formatNumber(bytes / k ** i)} ${sizes[i]}`
  }

  return {
    parseNumber,
    formatNumber,
    formatBytes,
    formatCurrency,
  }
}

export function useNumber(options?: { localeIso?: string }) {
  const { localeIso: providedLocaleIso } = options ?? {}

  if (providedLocaleIso) {
    return {
      ...createNumberUtils(() => providedLocaleIso),
      separators: computed(() => getSeparators(providedLocaleIso)),
      getSeparators,
    }
  }

  const { currentLocaleCode } = useLocale()
  const separators = computed(() => getSeparators(currentLocaleCode.value))

  const summaryMetricOptions = computed(() => {
    return [
      { id: SummaryEnum.SUM, label: $t(`summaryEnum.${SummaryEnum.SUM}`) },
      { id: SummaryEnum.AVERAGE, label: $t(`summaryEnum.${SummaryEnum.AVERAGE}`) },
      { id: SummaryEnum.MEDIAN, label: $t(`summaryEnum.${SummaryEnum.MEDIAN}`) },
      { id: SummaryEnum.COUNT, label: $t(`summaryEnum.${SummaryEnum.COUNT}`) },
    ]
  })

  return {
    ...createNumberUtils(() => currentLocaleCode.value),
    separators,
    summaryMetricOptions,
    getSeparators,
  }
}
