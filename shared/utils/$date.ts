// `$date` and `$duration` keep dayjs' API on top of Temporal; see `docs/date-migration.md`

// Types
import type { Datetime } from '../types/datetime.type'
import type { DateInput, DateOptionType } from '../date/gentl-date'
import type { DurationUnitsObject, DurationUnitType } from '../date/gentl-duration'

// Functions
import { createDate, GentlDate, isGentlDate } from '../date/gentl-date'
import { GentlDuration, isDuration } from '../date/gentl-duration'
import { isUtcZone, localTimeZone, wallToEpoch } from '../date/wall-clock'

export type { DateMode, DateOptionType } from '../date/gentl-date'
export type { DurationUnitsObject, DurationUnitType } from '../date/gentl-duration'
export type {
  ManipulateType,
  OpUnitType,
  QUnitType,
  StartOfUnit,
  UnitType,
} from '../date/units'
export type { GentlDate, GentlDuration }

/** The date `$date` returns; the name stays for the apps' prop and variable types */
export type Dayjs = GentlDate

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
  return new GentlDuration(input, unit)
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

  return new GentlDate(ms, isUtcZone(timeZone) ? 'utc' : 'tz', timeZone)
}

tz.guess = () => localTimeZone()

/**
 * Stands in for the `dayjs` default export, so code that called `dayjs(...)`, `dayjs.utc`, `dayjs.tz`,
 * `dayjs.isDayjs` or `dayjs.duration` keeps working; `dayjs.extend` does nothing. New code uses `$date`.
 */
export function dayjs(date?: Datetime, format?: DateOptionType, strict?: boolean) {
  const isUtc = typeof format === 'object' && format !== null && !Array.isArray(format) && !!format.utc

  return createDate(date, { format, strict, utc: isUtc })
}

dayjs.utc = (date?: Datetime, format?: DateOptionType, strict?: boolean) => createDate(date, { format, strict, utc: true })
dayjs.tz = tz
dayjs.unix = (seconds: number) => createDate(seconds * 1000)
dayjs.isDayjs = (value: unknown): value is GentlDate => {
  return isGentlDate(value) || !!(value && typeof value === 'object' && '$isDayjsObject' in value)
}
dayjs.duration = $duration
dayjs.isDuration = isDuration
dayjs.locale = () => 'en'
dayjs.extend = (..._args: unknown[]) => dayjs

// `dayjs.OptionType` and `dayjs.Dayjs` in the apps' signatures
// eslint-disable-next-line ts/no-namespace
export declare namespace dayjs {
  type OptionType = DateOptionType
  type Dayjs = GentlDate
  type ConfigType = Datetime
}
