// `$date` and `$duration` keep dayjs' methods on top of Temporal; see `docs/date-migration.md`

// Types
import type { Datetime } from '../types/datetime.type'
import type { DateInput, DateOptionType } from '../date/date-value'
import type { DurationUnitsObject, DurationUnitType } from '../date/duration-value'

// Functions
import { createDate, DateValue, isDateValue } from '../date/date-value'
import { DurationValue, isDuration } from '../date/duration-value'
import { isUtcZone, localTimeZone, wallToEpoch } from '../date/wall-clock'

export type { DateMode, DateOptionType } from '../date/date-value'
export type { DurationUnitsObject, DurationUnitType } from '../date/duration-value'
export type {
  ManipulateType,
  OpUnitType,
  QUnitType,
  StartOfUnit,
  UnitType,
} from '../date/units'
export type { DateValue, DurationValue }
export { isDateValue, isDuration }

/**
 * A date, read as dayjs reads it: `undefined` is now, `null` invalid, `'2024-08-19 12:00'` wall-clock time
 * in the local zone. `{ utc: true }` reads and keeps it in UTC (`{ utc: undefined }` too); a format string,
 * or several, parses by dayjs' format tokens, and `strict` requires an exact match.
 */
export function $date(date?: Datetime, format?: DateOptionType, strict?: boolean) {
  let isUtc = false

  if (typeof format === 'object' && format !== null && !Array.isArray(format) && 'utc' in format) {
    isUtc = format.utc ?? true
  }

  return createDate(date, { format, strict, utc: isUtc })
}

/** A length of time: `$duration(90, 'minute')`, `$duration(5400000)`, `$duration({ hours: 1 })`, `$duration('PT1H')` */
export function $duration(input?: number | string | DurationUnitsObject, unit?: DurationUnitType) {
  return new DurationValue(input, unit)
}

/**
 * Wall-clock time in `zone`: `'2024-08-19 12:00'` in Prague. A repeated time (DST fall-back) takes
 * the earlier instant, a skipped one moves forward. A `Date`, number or date is that instant in `zone`.
 */
function tz(input: DateInput, formatOrZone?: string, zone?: string) {
  const timeZone = zone ?? formatOrZone ?? localTimeZone()
  const format = zone ? formatOrZone : undefined

  if (typeof input !== 'string') {
    return createDate(input).tz(timeZone)
  }

  const wall = createDate(input, { format, utc: true })

  if (!wall.isValid()) {
    return wall.tz(timeZone)
  }

  const ms = wallToEpoch(timeZone, {
    year: wall.year(),
    month: wall.month(),
    day: wall.date(),
    hour: wall.hour(),
    minute: wall.minute(),
    second: wall.second(),
    millisecond: wall.millisecond(),
  })

  return new DateValue(ms, isUtcZone(timeZone) ? 'utc' : 'tz', timeZone)
}

tz.guess = () => localTimeZone()

/** Reads `date` in UTC and keeps it there, as `$date(date, { utc: true })` */
$date.utc = (date?: Datetime, format?: DateOptionType, strict?: boolean) => createDate(date, { format, strict, utc: true })
$date.tz = tz
$date.unix = (seconds: number) => createDate(seconds * 1000)
