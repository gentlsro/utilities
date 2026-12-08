export const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const

export const EN_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const

export type LocaleNames = {
  months: readonly string[]
  monthsShort: readonly string[]
  weekdays: readonly string[]
  weekdaysShort: readonly string[]
  weekdaysMin: readonly string[]
}

const EN: LocaleNames = {
  months: EN_MONTHS,
  monthsShort: EN_MONTHS.map(name => name.slice(0, 3)),
  weekdays: EN_WEEKDAYS,
  weekdaysShort: EN_WEEKDAYS.map(name => name.slice(0, 3)),
  weekdaysMin: EN_WEEKDAYS.map(name => name.slice(0, 2)),
}

const cache = new Map<string, LocaleNames>([['en', EN]])

/**
 * Month and weekday names for `format`. English is dayjs' default and the only locale the apps used;
 * any other locale comes from `Intl`, so its forms may differ from dayjs' locale files.
 */
export function getLocaleNames(locale: string): LocaleNames {
  const cached = cache.get(locale)

  if (cached) {
    return cached
  }

  const names = (options: Intl.DateTimeFormatOptions, dates: Date[]) => {
    const formatter = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' })

    return dates.map(date => formatter.format(date))
  }

  const months = Array.from({ length: 12 }, (_, month) => new Date(Date.UTC(2021, month, 1)))

  // 2021-01-03 is a Sunday
  const weekdays = Array.from({ length: 7 }, (_, day) => new Date(Date.UTC(2021, 0, 3 + day)))

  const result: LocaleNames = {
    months: names({ month: 'long' }, months),
    monthsShort: names({ month: 'short' }, months),
    weekdays: names({ weekday: 'long' }, weekdays),
    weekdaysShort: names({ weekday: 'short' }, weekdays),
    weekdaysMin: names({ weekday: 'narrow' }, weekdays),
  }

  cache.set(locale, result)

  return result
}
