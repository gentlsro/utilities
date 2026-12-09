// Native Temporal helpers for @gentl/utilities.
// No wrapper class: dates are `Temporal.PlainDate`, `Temporal.ZonedDateTime`, `Temporal.PlainDateTime`, or `Temporal.Instant`.

import type { Datetime, TemporalDate } from '../types/datetime.type'
import { formatDatePattern, parseDatePattern } from '../date/format'

export { formatDatePattern, parseDatePattern }

export type PlainDateBoundaryUnit = 'year' | 'quarter' | 'month' | 'week' | 'isoWeek' | 'day'
export type DateBoundaryUnit = PlainDateBoundaryUnit | 'hour' | 'minute' | 'second'

export type DateParseOptions = {
  /** Read and represent the value in UTC instead of the local time zone */
  utc?: boolean

  /** Explicit IANA time zone (takes precedence over `utc`) */
  timeZone?: string

  /** Explicit format template (e.g. `DD.MM.YYYY`) for strict string parsing */
  format?: string
}

const TEMPORAL_DATE_TAGS = new Set([
  '[object Temporal.PlainDate]',
  '[object Temporal.PlainDateTime]',
  '[object Temporal.ZonedDateTime]',
  '[object Temporal.Instant]',
  '[object Temporal.PlainYearMonth]',
])

// `YYYY-MM`
const ISO_YEAR_MONTH = /^\d{4}-\d{2}$/
// `YYYY-MM-DD`
const ISO_PLAIN_DATE = /^\d{4}-\d{2}-\d{2}$/
// `YYYY-MM-DD[T ]HH:mm[:ss[.f+]]` without zone or offset
const ISO_PLAIN_DATETIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?$/
// ISO string with an explicit offset or `Z`, with or without an IANA `[Zone]` suffix
const ISO_INSTANT_OR_ZONED = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}(?::?\d{2})?)(?:\[[^\]]+\])?$/i

function temporalTag(value: unknown) {
  return Object.prototype.toString.call(value)
}

/** The zone the code runs in, read on each call so tests and SSR can change `TZ` at runtime */
export function localTimeZone(): string {
  return Temporal.Now.timeZoneId()
}

export function isTemporalDate(value: unknown): value is TemporalDate {
  return TEMPORAL_DATE_TAGS.has(temporalTag(value))
}

export function isPlainDate(value: unknown): value is Temporal.PlainDate {
  return temporalTag(value) === '[object Temporal.PlainDate]'
}

export function isPlainDateTime(value: unknown): value is Temporal.PlainDateTime {
  return temporalTag(value) === '[object Temporal.PlainDateTime]'
}

export function isPlainYearMonth(value: unknown): value is Temporal.PlainYearMonth {
  return temporalTag(value) === '[object Temporal.PlainYearMonth]'
}

export function isZonedDateTime(value: unknown): value is Temporal.ZonedDateTime {
  return temporalTag(value) === '[object Temporal.ZonedDateTime]'
}

export function isInstant(value: unknown): value is Temporal.Instant {
  return temporalTag(value) === '[object Temporal.Instant]'
}

/** Current instant via `Date.now()`, so Vitest fake timers control it consistently */
export function nowInstant(): Temporal.Instant {
  return Temporal.Instant.fromEpochMilliseconds(Date.now())
}

/** Current date and time in `timeZone` (local zone by default) */
export function now(timeZone = localTimeZone()): Temporal.ZonedDateTime {
  return nowInstant().toZonedDateTimeISO(timeZone)
}

/** Current calendar date in `timeZone` (local zone by default) */
export function today(timeZone = localTimeZone()): Temporal.PlainDate {
  return now(timeZone).toPlainDate()
}

function resolveZone(options?: DateParseOptions) {
  return options?.timeZone ?? (options?.utc ? 'UTC' : localTimeZone())
}

/**
 * Converts `input` into a `Temporal.ZonedDateTime`, or `undefined` when missing or invalid.
 * Does NOT turn `undefined` into "now" — call `now()` or `today()` explicitly.
 */
export function toZonedDateTime(input: Datetime, options?: DateParseOptions): Temporal.ZonedDateTime | undefined {
  if (input === null || input === undefined) {
    return undefined
  }

  const zone = resolveZone(options)

  if (isZonedDateTime(input)) {
    if (options?.timeZone) {
      return input.withTimeZone(options.timeZone)
    }

    return options?.utc ? input.withTimeZone('UTC') : input
  }

  if (isInstant(input)) {
    return input.toZonedDateTimeISO(zone)
  }

  if (isPlainDate(input)) {
    return input.toZonedDateTime(zone)
  }

  if (isPlainDateTime(input)) {
    return input.toZonedDateTime(zone)
  }

  if (isPlainYearMonth(input)) {
    return input.toPlainDate({ day: 1 }).toZonedDateTime(zone)
  }

  if (input instanceof Date) {
    const ms = input.getTime()

    return Number.isNaN(ms) ? undefined : Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone)
  }

  if (typeof input === 'number') {
    return Number.isFinite(input)
      ? Temporal.Instant.fromEpochMilliseconds(Math.trunc(input)).toZonedDateTimeISO(zone)
      : undefined
  }

  if (typeof input !== 'string') {
    return undefined
  }

  const trimmed = input.trim()

  if (!trimmed) {
    return undefined
  }

  if (options?.format) {
    return parseDatePattern(trimmed, options.format)?.toZonedDateTime(zone)
  }

  try {
    if (ISO_PLAIN_DATE.test(trimmed)) {
      return Temporal.PlainDate.from(trimmed).toZonedDateTime(zone)
    }

    if (ISO_YEAR_MONTH.test(trimmed)) {
      return Temporal.PlainYearMonth.from(trimmed).toPlainDate({ day: 1 }).toZonedDateTime(zone)
    }

    if (ISO_PLAIN_DATETIME.test(trimmed)) {
      return Temporal.PlainDateTime.from(trimmed.replace(' ', 'T')).toZonedDateTime(zone)
    }

    if (ISO_INSTANT_OR_ZONED.test(trimmed)) {
      const iso = trimmed.replace(' ', 'T')

      if (iso.includes('[')) {
        const zoned = Temporal.ZonedDateTime.from(iso)

        return options?.timeZone || options?.utc ? zoned.withTimeZone(zone) : zoned
      }

      // Temporal.Instant.from requires `HH:MM` or `HHMM` for offsets; normalize bare `±HH` (e.g. `+09`)
      const normalized = iso.replace(/([+-]\d{2})$/, '$1:00')

      return Temporal.Instant.from(normalized).toZonedDateTimeISO(zone)
    }
  } catch {
    return undefined
  }

  // Fallback for non-ISO date strings such as `06/15/2026` or `2026-06-15 14:30:00 UTC`
  const ms = new Date(trimmed).getTime()

  return Number.isNaN(ms) ? undefined : Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone)
}

/**
 * Converts `input` into a calendar `Temporal.PlainDate`, or `undefined` when missing or invalid.
 */
export function toPlainDate(input: Datetime, options?: DateParseOptions): Temporal.PlainDate | undefined {
  if (input === null || input === undefined) {
    return undefined
  }

  if (isPlainDate(input)) {
    return input
  }

  if (isPlainDateTime(input)) {
    return input.toPlainDate()
  }

  if (isPlainYearMonth(input)) {
    return input.toPlainDate({ day: 1 })
  }

  if (typeof input === 'string' && !options?.format) {
    const trimmed = input.trim()

    if (ISO_PLAIN_DATE.test(trimmed)) {
      try {
        return Temporal.PlainDate.from(trimmed)
      } catch {
        return undefined
      }
    }

    if (ISO_YEAR_MONTH.test(trimmed)) {
      try {
        return Temporal.PlainYearMonth.from(trimmed).toPlainDate({ day: 1 })
      } catch {
        return undefined
      }
    }
  }

  return toZonedDateTime(input, options)?.toPlainDate()
}

/**
 * Converts `input` into a `Temporal.Instant`, or `undefined` when missing or invalid.
 */
export function toInstant(input: Datetime, options?: DateParseOptions): Temporal.Instant | undefined {
  if (input === null || input === undefined) {
    return undefined
  }

  if (isInstant(input)) {
    return input
  }

  if (isZonedDateTime(input)) {
    return input.toInstant()
  }

  if (input instanceof Date) {
    const ms = input.getTime()

    return Number.isNaN(ms) ? undefined : Temporal.Instant.fromEpochMilliseconds(ms)
  }

  if (typeof input === 'number') {
    return Number.isFinite(input) ? Temporal.Instant.fromEpochMilliseconds(Math.trunc(input)) : undefined
  }

  return toZonedDateTime(input, options)?.toInstant()
}

function startOfPlainDate(date: Temporal.PlainDate, unit: PlainDateBoundaryUnit): Temporal.PlainDate {
  switch (unit) {
    case 'year':
      return date.with({ month: 1, day: 1 })
    case 'quarter':
      return date.with({ month: Math.floor((date.month - 1) / 3) * 3 + 1, day: 1 })
    case 'month':
      return date.with({ day: 1 })
    case 'week':
      // Sunday = 0 (Temporal dayOfWeek: 1 = Monday .. 7 = Sunday)
      return date.subtract({ days: date.dayOfWeek % 7 })
    case 'isoWeek':
      return date.subtract({ days: date.dayOfWeek - 1 })
    case 'day':
      return date
  }
}

function endOfPlainDate(date: Temporal.PlainDate, unit: PlainDateBoundaryUnit): Temporal.PlainDate {
  switch (unit) {
    case 'year':
      return date.with({ month: 12, day: 31 })
    case 'quarter': {
      const startMonth = Math.floor((date.month - 1) / 3) * 3 + 1

      return date.with({ month: startMonth, day: 1 }).add({ months: 3 }).subtract({ days: 1 })
    }
    case 'month':
      return date.with({ day: date.daysInMonth })
    case 'week':
      return startOfPlainDate(date, 'week').add({ days: 6 })
    case 'isoWeek':
      return startOfPlainDate(date, 'isoWeek').add({ days: 6 })
    case 'day':
      return date
  }
}

export function startOf(date: Temporal.PlainDate, unit: PlainDateBoundaryUnit): Temporal.PlainDate
export function startOf(date: Temporal.ZonedDateTime, unit: DateBoundaryUnit): Temporal.ZonedDateTime
export function startOf(
  date: Temporal.PlainDate | Temporal.ZonedDateTime,
  unit: DateBoundaryUnit,
): Temporal.PlainDate | Temporal.ZonedDateTime {
  if (isPlainDate(date)) {
    return startOfPlainDate(date, unit as PlainDateBoundaryUnit)
  }

  if (unit === 'hour' || unit === 'minute' || unit === 'second') {
    return date.round({ smallestUnit: unit, roundingMode: 'floor' })
  }

  return startOfPlainDate(date.toPlainDate(), unit).toZonedDateTime(date.timeZoneId)
}

export function endOf(date: Temporal.PlainDate, unit: PlainDateBoundaryUnit): Temporal.PlainDate
export function endOf(date: Temporal.ZonedDateTime, unit: DateBoundaryUnit): Temporal.ZonedDateTime
export function endOf(
  date: Temporal.PlainDate | Temporal.ZonedDateTime,
  unit: DateBoundaryUnit,
): Temporal.PlainDate | Temporal.ZonedDateTime {
  if (isPlainDate(date)) {
    return endOfPlainDate(date, unit as PlainDateBoundaryUnit)
  }

  if (unit === 'hour') {
    return date.with({ minute: 59, second: 59, millisecond: 999, microsecond: 999, nanosecond: 999 })
  }

  if (unit === 'minute') {
    return date.with({ second: 59, millisecond: 999, microsecond: 999, nanosecond: 999 })
  }

  if (unit === 'second') {
    return date.with({ millisecond: 999, microsecond: 999, nanosecond: 999 })
  }

  return endOfPlainDate(date.toPlainDate(), unit).toZonedDateTime({
    timeZone: date.timeZoneId,
    plainTime: { hour: 23, minute: 59, second: 59, millisecond: 999 },
  })
}

export function isSameDay(
  a: Temporal.PlainDate | Temporal.PlainDateTime | Temporal.ZonedDateTime,
  b: Temporal.PlainDate | Temporal.PlainDateTime | Temporal.ZonedDateTime,
): boolean {
  const dayA = isPlainDate(a) ? a : a.toPlainDate()
  const dayB = isPlainDate(b) ? b : b.toPlainDate()

  return dayA.equals(dayB)
}

export function isBetweenDates(
  date: Temporal.PlainDate,
  start: Temporal.PlainDate,
  end: Temporal.PlainDate,
  inclusivity: '[]' | '()' | '[)' | '(]' = '[]',
): boolean {
  const [low, high] = Temporal.PlainDate.compare(start, end) <= 0 ? [start, end] : [end, start]
  const cmpLow = Temporal.PlainDate.compare(date, low)
  const cmpHigh = Temporal.PlainDate.compare(date, high)

  const afterLow = inclusivity[0] === '[' ? cmpLow >= 0 : cmpLow > 0
  const beforeHigh = inclusivity[1] === ']' ? cmpHigh <= 0 : cmpHigh < 0

  return afterLow && beforeHigh
}
