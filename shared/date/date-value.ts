import type { ManipulateType, OpUnitType, QUnitType, StartOfUnit, UnitType } from './units'
import type { WallFields } from './wall-clock'

import { isNil } from 'lodash-es'

import { normalizeUnit } from './units'
import { getLocaleNames } from './locale-names'
import { parseByFormat } from './parse-format'
import { GentlDuration } from './gentl-duration'
import { clipEpoch, isUtcZone, localTimeZone, wallToEpoch } from './wall-clock'

/**
 * - `local`: the zone the code runs in, as `$date()`
 * - `utc`: UTC, as `$date(value, { utc: true })` or `.utc()`
 * - `tz`: a named zone or fixed offset, as `.tz('Europe/Prague')`
 */
export type DateMode = 'local' | 'utc' | 'tz'

/** What `$date` accepts as a date */
export type DateInput = GentlDate | Date | number | string | null | undefined

/** The second argument of `$date`: a parse format, several, or `{ utc }` */
export type DateOptionType = string | string[] | { utc?: boolean, locale?: string, format?: string }

const MS_MINUTE = 60_000
const MS_DAY = 86_400_000
const MS_WEEK = 7 * MS_DAY
const INVALID_DATE = 'Invalid Date'
const FORMAT_DEFAULT = 'YYYY-MM-DDTHH:mm:ssZ'
const FORMAT_UTC_DEFAULT = 'YYYY-MM-DDTHH:mm:ss[Z]'
const FORMAT_TOKENS = /\[([^\]]+)\]|YYYY|YY|M{1,4}|D{1,2}|d{1,4}|H{1,2}|h{1,2}|a|A|m{1,2}|s{1,2}|Z{1,2}|SSS/g

/**
 * `YYYY-MM-DD HH:mm:ss.SSS` and its shorter or separator-less forms, read as wall-clock time.
 * Anything else (an offset, `Z`, words) goes to `new Date(text)`, as in dayjs.
 */
// dayjs' own pattern, kept as is: its optional groups decide which strings count as wall-clock time
// eslint-disable-next-line regexp/no-misleading-capturing-group
const WALL_CLOCK_STRING = /^(\d{4})[-/]?(\d{1,2})?[-/]?(\d{0,2})[T\s]*(\d{1,2})?:?(\d{1,2})?:?(\d{1,2})?[.:]?(\d+)?$/i

// The zoned date is derived from the plain fields and cached outside the instance, so the
// instance stays a plain object of primitives for Vue, `klona` and `isEqual`
const zonedCache = new WeakMap<GentlDate, Temporal.ZonedDateTime>()

function pad(value: number, length = 2) {
  return String(value).padStart(length, '0')
}

function truncateTowardZero(value: number) {
  return value < 0 ? Math.ceil(value) || 0 : Math.floor(value)
}

/**
 * An immutable date in a time zone, with the dayjs API the apps use (`format`, `startOf`, `add`,
 * `diff`, `isSame`, `tz`...) and dayjs' semantics, backed by `Temporal.ZonedDateTime`.
 *
 * Calendar arithmetic and DST follow Temporal where dayjs was wrong (see the migration notes).
 * `toZonedDateTime()` and `toPlainDate()` hand over to Temporal directly.
 */
export class GentlDate {
  /** Epoch milliseconds; NaN for an invalid date */
  readonly $ms: number
  readonly $mode: DateMode

  /** IANA zone id or fixed offset (`+02:00`) */
  readonly $zone: string
  readonly $locale: string

  /** Lets `dayjs.isDayjs` from a leftover dayjs import recognize this date */
  readonly $isDayjsObject = true

  /** Immutable, so Vue never wraps it in a proxy */
  readonly __v_skip = true

  // No-argument construction is allowed for `klona`, which clones through `new constructor()`
  constructor(ms = Date.now(), mode: DateMode = 'local', zone?: string, locale = 'en') {
    this.$ms = ms
    this.$mode = mode
    this.$zone = zone ?? (mode === 'utc' ? 'UTC' : localTimeZone())
    this.$locale = locale
  }

  // #region Validity and conversion

  isValid() {
    return !Number.isNaN(this.$ms)
  }

  valueOf() {
    return this.$ms
  }

  unix() {
    return Math.floor(this.$ms / 1000)
  }

  toDate() {
    return new Date(this.$ms)
  }

  /** Throws a RangeError for an invalid date, as dayjs and `Date` do */
  toISOString() {
    return new Date(this.$ms).toISOString()
  }

  toJSON() {
    return this.isValid() ? this.toISOString() : null
  }

  toString() {
    return new Date(this.$ms).toUTCString()
  }

  clone() {
    return rewrap(this, this.$ms)
  }

  /** This date as a `Temporal.ZonedDateTime` in its zone */
  toZonedDateTime() {
    return zonedOf(this)
  }

  /** The calendar date in this date's zone */
  toPlainDate() {
    return zonedOf(this).toPlainDate()
  }

  // #endregion

  // #region Getters and setters

  year(): number
  year(value: number): GentlDate
  year(value?: number) {
    if (value === undefined) {
      return getOrSet(this, 'year')
    }

    return this.isValid() ? setYearMonth(this, Math.trunc(Number(value)), wallOf(this).month) : this.clone()
  }

  /** 0-based */
  month(): number
  month(value: number): GentlDate
  month(value?: number) {
    if (value === undefined) {
      return getOrSet(this, 'month')
    }

    return this.isValid() ? setYearMonth(this, wallOf(this).year, Math.trunc(Number(value))) : this.clone()
  }

  /** Day of the month */
  date(): number
  date(value: number): GentlDate
  date(value?: number) {
    return getOrSet(this, 'day', value)
  }

  /** Day of the week, 0 for Sunday; setting it moves within the same Sunday-based week */
  day(): number
  day(value: number): GentlDate
  day(value?: number) {
    const weekday = this.isValid() ? zonedOf(this).dayOfWeek % 7 : Number.NaN

    if (value === undefined || !this.isValid()) {
      return value === undefined ? weekday : this.clone()
    }

    return withWall(this, { day: wallOf(this).day + (Number(value) - weekday) })
  }

  hour(): number
  hour(value: number): GentlDate
  hour(value?: number) {
    return getOrSet(this, 'hour', value)
  }

  minute(): number
  minute(value: number): GentlDate
  minute(value?: number) {
    return getOrSet(this, 'minute', value)
  }

  second(): number
  second(value: number): GentlDate
  second(value?: number) {
    return getOrSet(this, 'second', value)
  }

  millisecond(): number
  millisecond(value: number): GentlDate
  millisecond(value?: number) {
    return getOrSet(this, 'millisecond', value)
  }

  get(unit: UnitType | 'quarter' | 'Q'): number {
    switch (normalizeUnit(unit)) {
      case 'year': return this.year()
      case 'month': return this.month()
      case 'date': return this.date()
      case 'day': return this.day()
      case 'hour': return this.hour()
      case 'minute': return this.minute()
      case 'second': return this.second()
      case 'millisecond': return this.millisecond()
      case 'quarter': return this.quarter()
      default: throw new TypeError(`Unknown date unit: ${unit}`)
    }
  }

  /** Units it does not know return an unchanged copy, as in dayjs */
  set(unit: UnitType, value: number): GentlDate {
    switch (normalizeUnit(unit)) {
      case 'year': return this.year(value)
      case 'month': return this.month(value)
      case 'date': return this.date(value)
      case 'day': return this.day(value)
      case 'hour': return this.hour(value)
      case 'minute': return this.minute(value)
      case 'second': return this.second(value)
      case 'millisecond': return this.millisecond(value)
      default: return this.clone()
    }
  }

  quarter(): number
  quarter(value: number): GentlDate
  quarter(value?: number) {
    const month = this.month()

    if (value === undefined) {
      return Math.ceil((month + 1) / 3)
    }

    return this.month((month % 3) + (value - 1) * 3)
  }

  dayOfYear(): number
  dayOfYear(value: number): GentlDate
  dayOfYear(value?: number) {
    const dayOfYear = this.isValid() ? zonedOf(this).dayOfYear : Number.NaN

    return isNil(value) ? dayOfYear : this.add(value - dayOfYear, 'day')
  }

  /** Day of the ISO week, 1 for Monday to 7 for Sunday */
  isoWeekday(): number
  isoWeekday(value: number): GentlDate
  isoWeekday(value?: number) {
    if (value === undefined) {
      return this.day() || 7
    }

    return this.day(this.day() % 7 ? value : value - 7)
  }

  isoWeek(): number
  isoWeek(value: number): GentlDate
  isoWeek(value?: number) {
    const week = this.isValid() ? zonedOf(this).weekOfYear! : Number.NaN

    return value === undefined ? week : this.add((value - week) * 7, 'day')
  }

  isoWeekYear() {
    return this.isValid() ? zonedOf(this).yearOfWeek! : Number.NaN
  }

  isoWeeksInYear() {
    return this.isValid() ? Temporal.PlainDate.from({ year: this.year(), month: 12, day: 28 }).weekOfYear! : Number.NaN
  }

  daysInMonth() {
    return this.isValid() ? zonedOf(this).daysInMonth : Number.NaN
  }

  isLeapYear() {
    return this.isValid() && zonedOf(this).inLeapYear
  }

  /** Without an argument, the locale `format` uses for names; with one, a copy in that locale */
  locale(): string
  locale(locale: string): GentlDate
  locale(locale?: string) {
    if (!locale) {
      return this.$locale
    }

    return new GentlDate(this.$ms, this.$mode, this.$zone, locale)
  }

  // #endregion

  // #region Arithmetic

  /**
   * Months, quarters and years keep the wall-clock time and clamp the day (31 January + 1 month is
   * the 29th of February); days and weeks keep the wall-clock time across DST; hours and smaller units
   * add exact time. Without a unit, or with one it does not know, the amount is milliseconds.
   */
  add(value: number | GentlDuration, unit?: ManipulateType | 'isoWeek'): GentlDate {
    // With dayjs' plugin order in the apps, a duration was added as its exact milliseconds (while
    // `subtract` takes it part by part); kept, so stored offsets keep landing where they did
    if (value instanceof GentlDuration) {
      return this.add(value.valueOf(), 'millisecond')
    }

    const amount = Number(value)

    if (!this.isValid() || !Number.isFinite(amount)) {
      return rewrap(this, Number.NaN)
    }

    const add = (duration: Temporal.DurationLike) => {
      try {
        return fromZoned(this, zonedOf(this).add(duration))
      } catch {
        return rewrap(this, Number.NaN)
      }
    }

    // As `Date` setters, a fractional amount truncates the resulting year or month, not the amount:
    // March minus 1.5 months is January
    const { year, month } = wallOf(this)
    const months = (count: number) => add({ months: Math.trunc(month + count) - month })

    switch (normalizeUnit(unit)) {
      case 'year': return add({ years: Math.trunc(year + amount) - year })
      case 'quarter': return months(amount * 3)
      case 'month': return months(amount)
      case 'week': return add({ days: Math.round(amount * 7) })
      case 'day': return add({ days: Math.round(amount) })
      case 'hour': return rewrap(this, clipEpoch(this.$ms + amount * 3_600_000))
      case 'minute': return rewrap(this, clipEpoch(this.$ms + amount * MS_MINUTE))
      case 'second': return rewrap(this, clipEpoch(this.$ms + amount * 1000))
      default: return rewrap(this, clipEpoch(this.$ms + amount))
    }
  }

  subtract(value: number | GentlDuration, unit?: ManipulateType | 'isoWeek'): GentlDate {
    if (value instanceof GentlDuration) {
      return addDuration(this, value, -1)
    }

    return this.add(Number(value) * -1, unit)
  }

  /**
   * The first instant of the unit in this date's zone. `week` starts on Sunday (dayjs' default
   * locale), `isoWeek` on Monday. A unit it does not know returns a copy.
   */
  startOf(unit?: StartOfUnit, isStartOf = true): GentlDate {
    if (!this.isValid()) {
      return this.clone()
    }

    const date = zonedOf(this).toPlainDate()
    const edge = (start: Temporal.PlainDate, end: Temporal.PlainDate) => {
      return isStartOf ? startOfDate(this, start) : endOfDate(this, end)
    }

    switch (normalizeUnit(unit)) {
      case 'year':
        return edge(date.with({ month: 1, day: 1 }), date.with({ month: 12, day: 31 }))
      case 'quarter': {
        const first = date.with({ month: Math.floor((date.month - 1) / 3) * 3 + 1, day: 1 })

        return edge(first, first.add({ months: 3 }).subtract({ days: 1 }))
      }
      case 'month':
        return edge(date.with({ day: 1 }), date.with({ day: date.daysInMonth }))
      case 'week': {
        const first = date.subtract({ days: date.dayOfWeek % 7 })

        return edge(first, first.add({ days: 6 }))
      }
      case 'isoweek': {
        const first = date.subtract({ days: date.dayOfWeek - 1 })

        return edge(first, first.add({ days: 6 }))
      }
      case 'day':
      case 'date':
        return edge(date, date)
      case 'hour':
        return startOfTime(this, 'hour', isStartOf)
      case 'minute':
        return startOfTime(this, 'minute', isStartOf)
      case 'second':
        return startOfTime(this, 'second', isStartOf)
      default:
        return this.clone()
    }
  }

  endOf(unit?: StartOfUnit): GentlDate {
    return this.startOf(unit, false)
  }

  /**
   * `this - other` in `unit`, truncated toward zero unless `float`. Months, quarters and years use
   * moment's month algorithm; days and weeks count calendar days across DST.
   */
  diff(other?: DateInput, unit?: QUnitType | OpUnitType, float = false): number {
    const that = toGentlDate(other)

    // dayjs compares two dates of different modes in the local zone
    const [a, b] = this.$mode === that.$mode ? [this, that] : [this.local(), that.local()]
    const ms = a.$ms - b.$ms
    const calendarMs = ms - (b.utcOffset() - a.utcOffset()) * MS_MINUTE
    const results: Record<string, () => number> = {
      year: () => monthDiff(a, b) / 12,
      month: () => monthDiff(a, b),
      quarter: () => monthDiff(a, b) / 3,
      week: () => calendarMs / MS_WEEK,
      day: () => calendarMs / MS_DAY,
      hour: () => ms / 3_600_000,
      minute: () => ms / MS_MINUTE,
      second: () => ms / 1000,
    }

    const result = results[normalizeUnit(unit)]?.() ?? ms

    return float ? result : truncateTowardZero(result)
  }

  // #endregion

  // #region Comparison

  /** Whether `other` falls in the same `unit` as this date, in this date's zone */
  isSame(other?: DateInput, unit?: StartOfUnit) {
    const value = toGentlDate(other).$ms

    return this.startOf(unit).$ms <= value && value <= this.endOf(unit).$ms
  }

  isBefore(other?: DateInput, unit?: StartOfUnit) {
    return this.endOf(unit).$ms < toGentlDate(other).$ms
  }

  isAfter(other?: DateInput, unit?: StartOfUnit) {
    return toGentlDate(other).$ms < this.startOf(unit).$ms
  }

  isSameOrBefore(other?: DateInput, unit?: StartOfUnit) {
    return this.isSame(other, unit) || this.isBefore(other, unit)
  }

  isSameOrAfter(other?: DateInput, unit?: StartOfUnit) {
    return this.isSame(other, unit) || this.isAfter(other, unit)
  }

  /** `inclusivity` is `'()'` (default), `'[]'`, `'[)'` or `'(]'`; the bounds may come in either order */
  isBetween(from: DateInput, to: DateInput, unit?: StartOfUnit, inclusivity: '()' | '[]' | '[)' | '(]' = '()') {
    const a = toGentlDate(from)
    const b = toGentlDate(to)
    const excludeA = inclusivity[0] === '('
    const excludeB = inclusivity[1] === ')'

    return ((excludeA ? this.isAfter(a, unit) : !this.isBefore(a, unit))
      && (excludeB ? this.isBefore(b, unit) : !this.isAfter(b, unit)))
    || ((excludeA ? this.isBefore(a, unit) : !this.isAfter(a, unit))
      && (excludeB ? this.isAfter(b, unit) : !this.isBefore(b, unit)))
  }

  // #endregion

  // #region Zones

  isUTC() {
    return this.$mode === 'utc'
  }

  /**
   * Without arguments, the offset from UTC in minutes. With one (minutes, or hours up to 16, or
   * `'+02:00'`), the same instant at that fixed offset, or the same wall-clock time with `keepLocalTime`.
   */
  utcOffset(): number
  utcOffset(offset: number | string, keepLocalTime?: boolean): GentlDate
  utcOffset(offset?: number | string, keepLocalTime?: boolean) {
    if (offset === undefined) {
      if (this.$mode === 'utc') {
        return 0
      }

      return this.isValid() ? Math.round(zonedOf(this).offsetNanoseconds / 6e10) : Number.NaN
    }

    let minutes: number

    if (typeof offset === 'string') {
      const match = offset.match(/([+-])(\d\d):?(\d\d)?/)

      if (!match) {
        return this
      }

      minutes = (match[1] === '+' ? 1 : -1) * (Number(match[2]) * 60 + Number(match[3] ?? 0))
    } else {
      minutes = Math.abs(offset) <= 16 ? offset * 60 : offset
    }

    if (minutes === 0) {
      return this.utc(keepLocalTime)
    }

    const sign = minutes < 0 ? '-' : '+'
    const zone = `${sign}${pad(Math.floor(Math.abs(minutes) / 60))}:${pad(Math.abs(minutes) % 60)}`

    return this.tz(zone, keepLocalTime)
  }

  /** The same instant in UTC, or the same wall-clock time in UTC with `keepLocalTime` */
  utc(keepLocalTime?: boolean) {
    return moveToZone(this, 'UTC', { mode: 'utc', keepLocalTime })
  }

  /** The same instant in the zone the code runs in */
  local() {
    return moveToZone(this, localTimeZone(), { mode: 'local' })
  }

  /** The same instant in `zone`, or the same wall-clock time there with `keepLocalTime` */
  tz(zone = localTimeZone(), keepLocalTime?: boolean) {
    return moveToZone(this, zone, { mode: isUtcZone(zone) ? 'utc' : 'tz', keepLocalTime })
  }

  /** The zone's name at this instant, such as `CET` (`'short'`) or `Central European Standard Time` (`'long'`) */
  offsetName(type: 'short' | 'long' = 'short') {
    return new Intl.DateTimeFormat('en-US', { timeZone: this.$zone, timeZoneName: type })
      .formatToParts(this.$ms)
      .find(part => part.type === 'timeZoneName')
      ?.value
  }

  // #endregion

  // #region Format

  /**
   * dayjs' format tokens: `YYYY YY M MM MMM MMMM D DD d dd ddd dddd H HH h hh a A m mm s ss SSS Z ZZ`
   * and `[escaped text]`. Without a template, ISO 8601 with the offset (`Z` in UTC mode).
   */
  format(template?: string) {
    if (!this.isValid()) {
      return INVALID_DATE
    }

    const str = template || (this.$mode === 'utc' ? FORMAT_UTC_DEFAULT : FORMAT_DEFAULT)
    const { year, month, day, hour, minute, second, millisecond } = wallOf(this)
    const weekday = zonedOf(this).dayOfWeek % 7
    const offset = this.utcOffset()
    const zone = `${offset < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`
    const names = getLocaleNames(this.$locale)

    const token = (match: string) => {
      switch (match) {
        case 'YY': return String(year).slice(-2)
        case 'YYYY': return pad(year, 4)
        case 'M': return String(month + 1)
        case 'MM': return pad(month + 1)
        case 'MMM': return names.monthsShort[month]
        case 'MMMM': return names.months[month]
        case 'D': return String(day)
        case 'DD': return pad(day)
        case 'd': return String(weekday)
        case 'dd': return names.weekdaysMin[weekday]
        case 'ddd': return names.weekdaysShort[weekday]
        case 'dddd': return names.weekdays[weekday]
        case 'H': return String(hour)
        case 'HH': return pad(hour)
        case 'h': return String(hour % 12 || 12)
        case 'hh': return pad(hour % 12 || 12)
        case 'a': return hour < 12 ? 'am' : 'pm'
        case 'A': return hour < 12 ? 'AM' : 'PM'
        case 'm': return String(minute)
        case 'mm': return pad(minute)
        case 's': return String(second)
        case 'ss': return pad(second)
        case 'SSS': return pad(millisecond, 3)
        case 'Z': return zone
        default: return zone.replace(':', '')
      }
    }

    return str.replace(FORMAT_TOKENS, (match, escaped) => escaped || token(match))
  }

  // #endregion
}

// #region Internals
// Module functions rather than private members: Vue's `UnwrapRef` drops private members, and a
// class with them is then no longer assignable to itself through a ref

function zonedOf(date: GentlDate) {
  let zoned = zonedCache.get(date)

  if (!zoned) {
    zoned = Temporal.Instant.fromEpochMilliseconds(date.$ms).toZonedDateTimeISO(date.$zone)
    zonedCache.set(date, zoned)
  }

  return zoned
}

/** A date in the same mode, zone and locale at another instant */
function rewrap(date: GentlDate, ms: number) {
  return new GentlDate(ms, date.$mode, date.$zone, date.$locale)
}

/** `rewrap` for a result Temporal already computed, which then needs no second conversion */
function fromZoned(date: GentlDate, zoned: Temporal.ZonedDateTime) {
  const result = rewrap(date, zoned.epochMilliseconds)

  zonedCache.set(result, zoned)

  return result
}

function wallOf(date: GentlDate): WallFields {
  const z = zonedOf(date)

  return {
    year: z.year,
    month: z.month - 1,
    day: z.day,
    hour: z.hour,
    minute: z.minute,
    second: z.second,
    millisecond: z.millisecond,
  }
}

/** The date moved to new wall-clock fields, which may overflow as in `Date` */
function withWall(date: GentlDate, fields: Partial<WallFields>) {
  if (!date.isValid()) {
    return date.clone()
  }

  return rewrap(date, wallToEpoch(date.$zone, { ...wallOf(date), ...fields }, zonedOf(date).offset))
}

function getOrSet(date: GentlDate, field: keyof WallFields, value?: number) {
  if (value === undefined) {
    return date.isValid() ? wallOf(date)[field] : Number.NaN
  }

  return withWall(date, { [field]: Number(value) })
}

/** Start of a calendar day in the date's zone */
function startOfDate(date: GentlDate, day: Temporal.PlainDate) {
  return fromZoned(date, day.toZonedDateTime({ timeZone: date.$zone }))
}

function endOfDate(date: GentlDate, day: Temporal.PlainDate) {
  const fields = { year: day.year, month: day.month - 1, day: day.day, hour: 23, minute: 59, second: 59, millisecond: 999 }

  return rewrap(date, wallToEpoch(date.$zone, fields))
}

/** Setting the month or year keeps the day, clamped to the target month: 31 January to February is the 29th */
function setYearMonth(date: GentlDate, year: number, month: number) {
  if (!Number.isFinite(year) || !Number.isFinite(month)) {
    return rewrap(date, Number.NaN)
  }

  const targetYear = year + Math.floor(month / 12)
  const targetMonth = ((month % 12) + 12) % 12
  const daysInMonth = Temporal.PlainYearMonth.from({ year: targetYear, month: targetMonth + 1 }).daysInMonth

  return withWall(date, { year: targetYear, month: targetMonth, day: Math.min(wallOf(date).day, daysInMonth) })
}

/** Years first, then months, days and time, each in its own unit (dayjs' `subtract(duration)`) */
function addDuration(date: GentlDate, duration: GentlDuration, sign: 1 | -1) {
  return date
    .add(duration.years() * sign, 'year')
    .add(duration.months() * sign, 'month')
    .add(duration.days() * sign, 'day')
    .add(duration.hours() * sign, 'hour')
    .add(duration.minutes() * sign, 'minute')
    .add(duration.seconds() * sign, 'second')
    .add(duration.milliseconds() * sign, 'millisecond')
}

const END_OF_TIME_UNIT = {
  hour: { minute: 59, second: 59, millisecond: 999 },
  minute: { second: 59, millisecond: 999 },
  second: { millisecond: 999 },
}

function startOfTime(date: GentlDate, unit: 'hour' | 'minute' | 'second', isStartOf: boolean) {
  const start = zonedOf(date).round({ smallestUnit: unit, roundingMode: 'floor' })
  const edge = isStartOf ? start : start.with(END_OF_TIME_UNIT[unit], { offset: 'prefer' })

  return rewrap(date, edge.epochMilliseconds)
}

function moveToZone(date: GentlDate, zone: string, options: { mode: DateMode, keepLocalTime?: boolean }) {
  const { mode, keepLocalTime } = options
  const targetZone = mode === 'utc' ? 'UTC' : zone

  if (!date.isValid()) {
    return new GentlDate(date.$ms, mode, targetZone, date.$locale)
  }

  // Throws a RangeError for an unknown zone, as dayjs does
  const zoned = zonedOf(date).withTimeZone(targetZone)
  const ms = keepLocalTime
    ? zonedOf(date).toPlainDateTime().toZonedDateTime(zoned.timeZoneId).epochMilliseconds
    : date.$ms

  return new GentlDate(ms, mode, zoned.timeZoneId, date.$locale)
}

// #endregion

/** Moment's month difference, which dayjs copies: whole months plus the fraction of the month between */
function monthDiff(a: GentlDate, b: GentlDate): number {
  if (a.date() < b.date()) {
    return -monthDiff(b, a)
  }

  const wholeMonths = (b.year() - a.year()) * 12 + (b.month() - a.month())
  const anchor = a.add(wholeMonths, 'month')
  const isBehind = b.$ms - anchor.$ms < 0
  const anchor2 = a.add(wholeMonths + (isBehind ? -1 : 1), 'month')

  return +(-(wholeMonths + (b.$ms - anchor.$ms) / (isBehind ? anchor.$ms - anchor2.$ms : anchor2.$ms - anchor.$ms)) || 0)
}

export function isGentlDate(value: unknown): value is GentlDate {
  return value instanceof GentlDate
}

/** A date from dayjs itself (a leftover import) */
function isForeignDayjs(value: unknown): value is { valueOf: () => number, isUTC?: () => boolean } {
  return !!value && typeof value === 'object' && !!(value as Record<string, unknown>).$isDayjsObject
}

/** `dayjs(value)`: a copy of a date, or `value` read in the local zone */
export function toGentlDate(value?: DateInput): GentlDate {
  return isGentlDate(value) ? value : createDate(value)
}

/**
 * Reads `input` as dayjs does:
 * - `undefined` is now, `null` is invalid
 * - a date (`GentlDate`) is copied, keeping its mode and zone; in UTC mode it moves to UTC
 * - a `Date` or number is that instant
 * - a string `YYYY-MM-DD[ HH:mm[:ss[.SSS]]]` is wall-clock time in the local zone (UTC in UTC mode);
 *   any other string goes to `new Date(string)`
 * - with a `format` (or several), dayjs' `customParseFormat` rules; `strict` also requires the result
 *   formatted back to equal the input
 */
export type CreateDateOptions = { format?: unknown, strict?: unknown, utc?: boolean }

export function createDate(input: unknown, options: CreateDateOptions = {}): GentlDate {
  const { format, strict, utc = false } = options
  const mode: DateMode = utc ? 'utc' : 'local'

  if (isGentlDate(input)) {
    return utc ? input.utc() : input.clone()
  }

  if (isForeignDayjs(input)) {
    return new GentlDate(input.valueOf(), utc || input.isUTC?.() ? 'utc' : 'local')
  }

  if (typeof format === 'string') {
    const date = new GentlDate(parseByFormat(input, format, utc), mode)

    // Loose equality, as dayjs: input number 1410715640579 equals format output '1410715640579'
    // eslint-disable-next-line eqeqeq
    if (strict === true && input != date.format(format)) {
      return new GentlDate(Number.NaN, mode)
    }

    return date
  }

  if (Array.isArray(format)) {
    for (const option of format) {
      const date = createDate(input, { format: option, strict, utc })

      if (date.isValid()) {
        return date
      }
    }

    return new GentlDate(Number.NaN, mode)
  }

  return new GentlDate(parseInput(input, utc), mode)
}

function parseInput(input: unknown, utc: boolean): number {
  if (input === null) {
    return Number.NaN
  }

  if (input === undefined) {
    return Date.now()
  }

  if (input instanceof Date) {
    return input.getTime()
  }

  if (typeof input === 'string' && !/z$/i.test(input)) {
    const match = input.match(WALL_CLOCK_STRING)

    if (match) {
      return wallToEpoch(utc ? 'UTC' : localTimeZone(), {
        year: Number(match[1]),
        month: Number(match[2]) - 1 || 0,
        day: Number(match[3] || 1),
        hour: Number(match[4] || 0),
        minute: Number(match[5] || 0),
        second: Number(match[6] || 0),
        // A fraction of a second: `.5` is 500 ms (dayjs read it as 5 ms)
        millisecond: Number((match[7] ?? '').padEnd(3, '0').slice(0, 3)),
      })
    }
  }

  return new Date(input as string).getTime()
}
