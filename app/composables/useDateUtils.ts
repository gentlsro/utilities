// Types
import type { PlainDateBoundaryUnit } from '../../shared/utils/date'
import type { Period } from '../types/period.type'

// Models
import { Day } from '../models/day.model'
import { DayEnum } from '../enums/day.enum'

// Functions
import { removeDatetimeSpaces } from '../functions/remove-datetime-spaces'
import { getDateTimeFormat } from '../functions/intl-formatters'
import { isSerializedInstant } from '../../shared/utils/is-wall-clock-date'
import {
  endOf,
  formatDatePattern,
  isPlainDate,
  isPlainDateTime,
  isPlainYearMonth,
  isZonedDateTime,
  localTimeZone,
  startOf,
  today,
  toPlainDate,
  toZonedDateTime,
} from '../../shared/utils/date'

// Constants
import { datetimeFormats } from '../i18n'

export type IExtendedPeriodOptions = {
  unit?: PlainDateBoundaryUnit
  firstDayOfWeek?: DayEnum
  minCountOfWeeks?: number
  period?: Period
  date?: Datetime

  /**
   * When true, instants and "today" are read in UTC instead of the local zone.
   */
  utc?: boolean
}

export type IExtendedPeriodOptionsApp = {
  unit?: PlainDateBoundaryUnit
  firstDayOfWeek?: DayEnum
  minCountOfWeeks?: number
  periodRef?: MaybeRefOrGetter<Period>
  dateRef?: MaybeRefOrGetter<Datetime>
  utc?: boolean
}

function withTimeZone(options?: Intl.DateTimeFormatOptions, timeZone?: string) {
  return timeZone && !options?.timeZone ? { ...options, timeZone } : options
}

function plainToUtcDate(date: Temporal.PlainDate | Temporal.PlainDateTime | Temporal.PlainYearMonth) {
  const year = date.year
  const month = date.month
  const day = 'day' in date ? date.day : 1
  const hour = 'hour' in date ? date.hour : 0
  const minute = 'minute' in date ? date.minute : 0
  const second = 'second' in date ? date.second : 0
  const millisecond = 'millisecond' in date ? date.millisecond : 0
  const result = new Date(Date.UTC(2000, month - 1, day, hour, minute, second, millisecond))

  // Date.UTC reads years 0-99 as 1900-1999
  result.setUTCFullYear(year)

  return result
}

function createDateUtils(getLocaleIso: () => string) {
  const localeUses24HourTime = () => {
    return (
      getDateTimeFormat(getLocaleIso(), { hour: 'numeric' })
        .formatToParts(new Date(2020, 0, 1, 13))
        .find(part => part.type === 'hour')
        ?.value
        .length === 2
    )
  }

  function formatWithIntl(
    date: Datetime,
    intlOptions: Intl.DateTimeFormatOptions | undefined,
    localeIso: string,
    shownTimeZone?: string,
    parseOptions?: IDateOptions,
  ) {
    if (isPlainDate(date) || isPlainDateTime(date) || isPlainYearMonth(date)) {
      return getDateTimeFormat(localeIso, { ...intlOptions, timeZone: 'UTC' })
        .format(plainToUtcDate(date))
    }

    const parsed = parseDate(date, parseOptions)

    if (!parsed) {
      return ''
    }

    // Preserve an explicit ZonedDateTime's own zone when the format options do not override it
    const effectiveZone = shownTimeZone ?? (isZonedDateTime(date) ? date.timeZoneId : undefined)

    return getDateTimeFormat(localeIso, withTimeZone(intlOptions, effectiveZone))
      .format(parsed.epochMilliseconds)
  }

  function formatWithTemplate(
    date: Datetime,
    template: string,
    localeIso: string,
    shownTimeZone?: string,
    parseOptions?: IDateOptions,
  ) {
    if (isPlainDate(date) || isPlainDateTime(date)) {
      return formatDatePattern(date, template, localeIso)
    }

    if (isPlainYearMonth(date)) {
      return formatDatePattern(date.toPlainDate({ day: 1 }), template, localeIso)
    }

    const parsed = parseDate(date, parseOptions)

    if (!parsed) {
      return ''
    }

    const shown = shownTimeZone ? parsed.withTimeZone(shownTimeZone) : parsed

    return formatDatePattern(shown, template, localeIso)
  }

  /**
   * `timeZone` shows a serialized instant (see `isSerializedInstant`) in that
   * IANA zone instead of the current one. A format with a zone of its own (the
   * `utc*` presets) keeps its zone. A string without a zone is shown as
   * written, and a `Date` or `Temporal` object keeps its own zone/calendar date.
   */
  const formatDate = (
    dateRef?: MaybeRefOrGetter<Datetime>,
    options: IDateOptions | DateFormatPreset = 'short',
    timeZone?: string,
  ) => {
    let date = toValue(dateRef)

    if (typeof date === 'string') {
      date = date.trim()
    }

    if (isNil(date) || date === '') {
      return ''
    }

    const shownTimeZone = isSerializedInstant(date) ? timeZone : undefined

    if (typeof options === 'string') {
      const predefined = datetimeFormats[options]
      const formatted = predefined
        ? formatWithIntl(date, predefined, getLocaleIso(), shownTimeZone)
        : formatWithTemplate(date, options, getLocaleIso(), shownTimeZone)

      return formatted.replace(/(\d{2})\.\s(\d{2})\.\s(\d{4})/g, '$1.$2.$3')
    }

    const { outputIntlOptions } = options
    const usedLocaleIso = options?.localeIso ?? getLocaleIso()

    if (typeof outputIntlOptions === 'string') {
      const predefined = datetimeFormats[outputIntlOptions]
      const formatted = predefined
        ? formatWithIntl(date, predefined, usedLocaleIso, shownTimeZone, options)
        : formatWithTemplate(date, outputIntlOptions, usedLocaleIso, shownTimeZone, options)

      return options?.removeSpaces ? removeDatetimeSpaces(formatted) : formatted
    }

    const formatted = formatWithIntl(date, outputIntlOptions, usedLocaleIso, shownTimeZone, options)

    return options?.removeSpaces ? removeDatetimeSpaces(formatted) : formatted
  }

  const formatTime = (
    timeRef: MaybeRefOrGetter<string>,
    options: {
      appendString?: string
    } = {},
  ) => {
    const time = toValue(timeRef)
    const { appendString = '' } = options

    return formatDate(
      `2020-01-01 ${time} ${appendString}`,
      { outputIntlOptions: 'time' },
    )
  }

  const parseDate = (
    dateRef: MaybeRefOrGetter<Datetime>,
    options?: IDateOptions,
  ): Temporal.ZonedDateTime | undefined => {
    const date = toValue(dateRef)

    return options?.isLocalString
      ? toZonedDateTime(date, { format: options?.format })
      : toZonedDateTime(date)
  }

  const getPeriod = (payload: IExtendedPeriodOptions = {}): Period => {
    const {
      date = undefined,
      period = undefined,
      firstDayOfWeek = DayEnum.MONDAY,
      unit = 'isoWeek',
      utc = false,
    } = payload

    const base = toPlainDate(period?.periodStart ?? date, { utc }) ?? today(utc ? 'UTC' : undefined)

    if (unit === 'isoWeek' || unit === 'week') {
      const currentDow = base.dayOfWeek % 7
      const back = (currentDow - firstDayOfWeek + 7) % 7
      const periodStart = base.subtract({ days: back })

      return {
        periodStart,
        periodEnd: periodStart.add({ days: 6 }),
      }
    }

    return {
      periodStart: startOf(base, unit),
      periodEnd: endOf(base, unit),
    }
  }

  const getExtendedPeriod = (payload: IExtendedPeriodOptions = {}): Period => {
    const {
      date = undefined,
      period = undefined,
      firstDayOfWeek = DayEnum.MONDAY,
      unit = 'isoWeek',
      minCountOfWeeks = 6,
      utc = false,
    } = payload

    const startBase = toPlainDate(period?.periodStart ?? date, { utc }) ?? today(utc ? 'UTC' : undefined)
    const endBase = toPlainDate(period?.periodEnd ?? date, { utc }) ?? startBase

    const periodStartObj = startOf(startBase, unit)
    const periodEndObj = endOf(endBase, unit)

    const startBack = ((periodStartObj.dayOfWeek % 7) - firstDayOfWeek + 7) % 7
    const periodStartExtended = periodStartObj.subtract({ days: startBack })

    const lastDayOfWeek = (firstDayOfWeek + 6) % 7
    const endForward = (lastDayOfWeek - (periodEndObj.dayOfWeek % 7) + 7) % 7
    let periodEndExtended = periodEndObj.add({ days: endForward })

    const totalDays = periodStartExtended.until(periodEndExtended, { largestUnit: 'day' }).days + 1
    const neededDays = Math.max(minCountOfWeeks * 7, Math.ceil(totalDays / 7) * 7)

    if (neededDays > totalDays) {
      periodEndExtended = periodEndExtended.add({ days: neededDays - totalDays })
    }

    return { periodStart: periodStartExtended, periodEnd: periodEndExtended }
  }

  const getDaysInPeriod = (
    periodRef: MaybeRefOrGetter<Period>,
    options: {
      excludedDays?: DayEnum[]
      currentPeriod?: Period
      utc?: boolean

      /** Today's calendar date (`YYYY-MM-DD`), see `Day` */
      today?: string
    } = {},
  ) => {
    const period = toValue(periodRef)
    const { excludedDays, currentPeriod, utc, today: todayDate } = options
    const days: Day[] = []
    let current = period.periodStart

    while (Temporal.PlainDate.compare(current, period.periodEnd) <= 0) {
      const day = new Day(current, currentPeriod || period, { useUtc: !!utc, today: todayDate })

      if (!excludedDays?.includes(day.dayOfWeek)) {
        days.push(day)
      }

      current = current.add({ days: 1 })
    }

    return days
  }

  /**
   * The calendar date (`Temporal.PlainDate`) of `dateRef` in the local zone (or UTC when `utc: true`).
   */
  const getCalendarDateValue = (
    dateRef?: MaybeRefOrGetter<Datetime>,
    options: { utc?: boolean } = {},
  ): Temporal.PlainDate => {
    const value = toValue(dateRef)

    return toPlainDate(value, { utc: options.utc }) ?? today(options.utc ? 'UTC' : undefined)
  }

  /**
   * Checks if the given `from` and `to` dates form a valid range (`from <= to`).
   */
  const isValidRange = (
    fromRef: MaybeRefOrGetter<Datetime>,
    toRef?: MaybeRefOrGetter<Datetime>,
  ) => {
    const from = toValue(fromRef)
    const to = toValue(toRef)

    // If no `to` date is provided, we assume that the `from` date is valid
    if (!to) {
      return true
    }

    const fromDate = toZonedDateTime(from)
    const toDate = toZonedDateTime(to)

    if (!fromDate || !toDate) {
      return false
    }

    return Temporal.Instant.compare(fromDate.toInstant(), toDate.toInstant()) <= 0
  }

  return {
    localeUses24HourTime,
    getExtendedPeriod,
    getDaysInPeriod,
    getPeriod,
    getCalendarDateValue,
    formatDate,
    formatTime,
    parseDate,
    isValidRange,
  }
}

/**
 * Epoch milliseconds at the start of the date's calendar day in the local zone (ignoring the time part).
 */
export function getDateSimpleValue(dateRef: MaybeRefOrGetter<Datetime>) {
  const date = toValue(dateRef)
  const parsed = toZonedDateTime(date)

  return parsed ? parsed.startOfDay().epochMilliseconds : Number.NaN
}

export function useDateUtils(options?: { localeIso?: string }) {
  const { localeIso: providedLocaleIso } = options ?? {}

  if (providedLocaleIso) {
    return createDateUtils(() => providedLocaleIso)
  }

  const { currentLocale, getLocaleDateFormat } = useLocale()
  const dateUtils = createDateUtils(() => currentLocale.value.code)

  function parseDate(
    dateRef: MaybeRefOrGetter<Datetime>,
    options?: IDateOptions,
  ) {
    const date = toValue(dateRef)

    const { $i18n } = tryUseNuxtApp() ?? {}
    const locales = toValue($i18n?.locales) ?? []
    const usedLocaleIso = options?.localeIso ?? currentLocale.value.code
    const usedLocale = locales.find(locale => locale.code === usedLocaleIso)
    const formatForParse = (usedLocale as { dateFormat?: string })?.dateFormat
      ?? getLocaleDateFormat(usedLocaleIso)

    return dateUtils.parseDate(
      date,
      { ...options, format: formatForParse },
    )
  }

  function getPeriod(payload: IExtendedPeriodOptionsApp) {
    const {
      dateRef = undefined,
      periodRef = undefined,
      firstDayOfWeek = DayEnum.MONDAY,
      unit = 'isoWeek',
      utc = false,
    } = payload ?? {}

    const date = toValue(dateRef)
    const period = toValue(periodRef)

    return dateUtils.getPeriod({ date, period, firstDayOfWeek, unit, utc })
  }

  function getExtendedPeriod(payload: IExtendedPeriodOptionsApp) {
    const {
      dateRef = undefined,
      periodRef = undefined,
      firstDayOfWeek = DayEnum.MONDAY,
      minCountOfWeeks = 0,
      unit = 'isoWeek',
      utc = false,
    } = payload

    const date = toValue(dateRef)
    const period = toValue(periodRef)

    return dateUtils.getExtendedPeriod({
      date,
      period,
      firstDayOfWeek,
      minCountOfWeeks,
      unit,
      utc,
    })
  }

  return {
    ...dateUtils,
    parseDate,
    getPeriod,
    getExtendedPeriod,
  }
}
