import type { ManipulateType, OpUnitType } from '../../shared/utils/$date'

// Types
import type { Period } from '../types/period.type'

// Models
import { Day } from '../models/day.model'
import { DayEnum } from '../enums/day.enum'

// Functions
import { removeDatetimeSpaces } from '../functions/remove-datetime-spaces'
import { getDateTimeFormat } from '../functions/intl-formatters'
import { isSerializedInstant } from '../../shared/utils/is-wall-clock-date'

// Constants
import { datetimeFormats } from '../i18n'

export type IExtendedPeriodOptions = {
  unit?: OpUnitType | ManipulateType | 'isoWeek'
  firstDayOfWeek?: DayEnum
  minCountOfWeeks?: number
  period?: Period
  date?: Datetime

  /**
   * When true, the period is built from UTC calendar dates instead of the
   * local ones. Calendars that store date-only values as UTC midnight must
   * pass this so their periods and days stay on the same calendar date.
   */
  utc?: boolean
}

export type IExtendedPeriodOptionsApp = {
  unit?: OpUnitType | ManipulateType | 'isoWeek'
  firstDayOfWeek?: DayEnum
  minCountOfWeeks?: number
  periodRef?: MaybeRefOrGetter<Period>
  dateRef?: MaybeRefOrGetter<Datetime>
  utc?: boolean
}

function withTimeZone(options?: Intl.DateTimeFormatOptions, timeZone?: string) {
  return timeZone && !options?.timeZone ? { ...options, timeZone } : options
}

function inTimeZone(date: DateValue, timeZone?: string) {
  return timeZone ? date.tz(timeZone) : date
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

  /**
   * `timeZone` shows a serialized instant (see `isSerializedInstant`) in that
   * IANA zone instead of the current one. A format with a zone of its own (the
   * `utc*` presets) keeps its zone. A string without a zone is shown as
   * written, and a `Date` or `DateValue` in the current zone: either may be built
   * in the zone the code runs in, so moving it would shift it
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

    const shownTimeZone = isSerializedInstant(date) ? timeZone : undefined

    // When using a predefined format, we use the corresponding Intl API
    if (typeof options === 'string') {
      const parsedDate = parseDate(date)

      if (!parsedDate.isValid()) {
        return ''
      }

      const isPredefinedFormat = datetimeFormats[options]

      if (isPredefinedFormat) {
        return getDateTimeFormat(getLocaleIso(), withTimeZone(datetimeFormats[options], shownTimeZone))
          .format(parsedDate.valueOf())
          .replace(/(\d{2})\.\s(\d{2})\.\s(\d{4})/g, '$1.$2.$3')
      } else {
        return inTimeZone(parsedDate, shownTimeZone)
          .format(options)
          .replace(/(\d{2})\.\s(\d{2})\.\s(\d{4})/g, '$1.$2.$3')
      }
    }

    // Otherwise we use the Intl API
    else {
      const { outputIntlOptions } = options
      const usedLocaleIso = options?.localeIso ?? getLocaleIso()
      const parsedDate = parseDate(date, options)

      if (!parsedDate.isValid()) {
        return ''
      }

      // When using a predefined format, we use the corresponding Intl API
      if (
        typeof outputIntlOptions === 'string'
        && datetimeFormats[outputIntlOptions]
      ) {
        const formattedDate = getDateTimeFormat(
          usedLocaleIso,
          withTimeZone(datetimeFormats[outputIntlOptions], shownTimeZone),
        ).format(parsedDate.valueOf())

        return options?.removeSpaces
          ? removeDatetimeSpaces(formattedDate)
          : formattedDate
      }

      // When using an explicit format, we use the dayjs API
      else if (typeof outputIntlOptions === 'string') {
        return inTimeZone(parsedDate, shownTimeZone).format(outputIntlOptions)
      }

      const formattedDate = getDateTimeFormat(usedLocaleIso, withTimeZone(outputIntlOptions, shownTimeZone))
        .format(parsedDate.valueOf())

      return options?.removeSpaces
        ? removeDatetimeSpaces(formattedDate)
        : formattedDate
    }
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
  ) => {
    const date = toValue(dateRef)

    return options?.isLocalString
      ? $date(date, options?.format)
      : $date(date)
  }

  const getPeriod = (payload: IExtendedPeriodOptions = {}): Period => {
    const {
      date = undefined,
      period = undefined,
      firstDayOfWeek = DayEnum.MONDAY,
      unit = 'isoWeek' as ManipulateType,
      utc = false,
    } = payload

    const periodStart = period?.periodStart || date
    let periodStartObj = $date(periodStart, { utc })?.startOf(unit)

    if (unit === 'isoWeek' || unit.startsWith('w')) {
      const firstDayOfWeekIdx = periodStartObj.day() < firstDayOfWeek
        ? firstDayOfWeek - 7
        : firstDayOfWeek

      periodStartObj = periodStartObj.day(firstDayOfWeekIdx)
    }

    return {
      periodStart: periodStartObj,
      periodEnd: periodStartObj.add(1, unit as ManipulateType).subtract(1),
    }
  }

  const getExtendedPeriod = (payload: IExtendedPeriodOptions = {}): Period => {
    const {
      date = undefined,
      period = undefined,
      firstDayOfWeek = DayEnum.MONDAY,
      unit = 'isoWeek' as ManipulateType,
      minCountOfWeeks: minCountOfWeeksArg = 6,
      utc = false,
    } = payload

    const periodStart = period?.periodStart || date
    const periodEnd = period?.periodEnd || date

    const periodStartObj = $date(periodStart, { utc })?.startOf(unit)
    const periodEndObj = $date(periodEnd, { utc })?.endOf(unit)

    const periodStartExtendedDayIdx
      = periodStartObj.day() < firstDayOfWeek ? firstDayOfWeek - 7 : firstDayOfWeek
    const periodStartExtended = periodStartObj.day(periodStartExtendedDayIdx)
    let periodEndExtended = periodEndObj.day() ? periodEndObj.day(7) : periodEndObj
    const diff = periodEndExtended.diff(periodStartExtended, 'day')

    const minCountOfWeeks = Math.max(minCountOfWeeksArg, Math.ceil(diff / 7))
    periodEndExtended = periodEndExtended.add(
      minCountOfWeeks * 7 - 1 - diff,
      'day',
    )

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
    const { excludedDays, currentPeriod, utc, today } = options
    const days: Day[] = []
    let current = period.periodStart

    while (current.isSameOrBefore(period.periodEnd)) {
      const day = new Day(current, currentPeriod || period, { useUtc: !!utc, today })

      if (!excludedDays?.includes(day.dayOfWeek)) {
        days.push(day)
      }

      current = current.add(1, 'day')
    }

    return days
  }

  /**
   * A calendar date as a value of the same shape the pickers store: local
   * midnight by default, UTC midnight of that same calendar date in UTC mode.
   */
  const getCalendarDateValue = (
    dateRef?: MaybeRefOrGetter<Datetime>,
    options: { utc?: boolean } = {},
  ) => {
    const dateString = $date(toValue(dateRef)).format('YYYY-MM-DD')

    return options.utc ? $date(dateString, { utc: true }) : $date(dateString)
  }

  /**
   * Checks if the given `from` and `to` dates make sense ~ `fromRef` must be
   * before `toRef` and both must be before the current date.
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

    return $date(from).isSameOrBefore($date(to))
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
 * Works the same way as `.valueOf()` but ignores the time part of the date
 */
export function getDateSimpleValue(dateRef: MaybeRefOrGetter<Datetime>) {
  const date = toValue(dateRef)

  return $date(date).startOf('day').valueOf()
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
