// `Temporal` is native in current Chrome, Firefox and Node 26; `app/plugins/temporal.ts` and
// `server/plugins/temporal.ts` load `temporal-polyfill` only where it is missing

const UTC_IDS = new Set(['UTC', 'ETC/UTC', 'ETC/UCT', 'UCT', 'ETC/GMT', 'GMT', 'Z'])

/** The zone the code runs in, read on each call: tests and SSR may change `TZ` at runtime */
export function localTimeZone() {
  return Temporal.Now.timeZoneId()
}

export function isUtcZone(zone: string) {
  return UTC_IDS.has(zone.toUpperCase())
}

export type WallFields = {
  year: number

  /** 0-based, as in `Date` */
  month: number
  day: number
  hour: number
  minute: number
  second: number
  millisecond: number
}

/**
 * Epoch milliseconds of a wall-clock time in `zone`, with `Date`'s overflow: every field rolls into the
 * next one (`month: 12` is January of the next year, `day: 0` the last day of the previous month).
 * A time that the zone skips moves forward and a repeated time takes the earlier instant, as `Date`
 * does, unless `preferOffset` names an offset that is still valid for that time.
 */
export function wallToEpoch(zone: string, fields: WallFields, preferOffset?: string): number {
  const { year, month, day, hour, minute, second, millisecond } = fields
  const values = [year, month, day, hour, minute, second, millisecond]

  if (!values.every(Number.isFinite)) {
    return Number.NaN
  }

  try {
    const wall = isInRange(fields)
      ? new Temporal.PlainDateTime(year, month + 1, day, hour, minute, second, millisecond)
      : rollOver(fields)

    const zoned = wall.toZonedDateTime(zone, { disambiguation: 'compatible' })

    // Only a repeated wall-clock time has another valid offset, so the slower lookup runs rarely
    if (!preferOffset || zoned.offset === preferOffset) {
      return zoned.epochMilliseconds
    }

    const { year: y, month: m, day: d, hour: h, minute: min, second: s, millisecond: ms } = wall
    const bag = { year: y, month: m, day: d, hour: h, minute: min, second: s, millisecond: ms }

    return Temporal.ZonedDateTime.from(
      { ...bag, timeZone: zone, offset: preferOffset },
      { offset: 'prefer', disambiguation: 'compatible' },
    ).epochMilliseconds
  } catch {
    return Number.NaN
  }
}

/** Integer fields that need no rolling over: the common case, and much faster to build */
function isInRange(fields: WallFields) {
  const { year, month, day, hour, minute, second, millisecond } = fields

  return Number.isInteger(year) && Number.isInteger(month) && Number.isInteger(day)
    && Number.isInteger(hour) && Number.isInteger(minute) && Number.isInteger(second) && Number.isInteger(millisecond)
    && month >= 0 && month <= 11 && day >= 1 && day <= 28
    && hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59 && second >= 0 && second <= 59
    && millisecond >= 0 && millisecond <= 999
}

/** `Date`'s overflow: each field rolls into the next, one unit at a time */
function rollOver(fields: WallFields) {
  const { year, month, day, hour, minute, second, millisecond } = fields
  let wall = Temporal.PlainDateTime.from({ year: Math.trunc(year), month: 1, day: 1 })
  const months = Math.trunc(month)
  const days = Math.trunc(day) - 1
  const time = ((Math.trunc(hour) * 60 + Math.trunc(minute)) * 60 + Math.trunc(second)) * 1000
    + Math.trunc(millisecond)

  // One unit at a time: a Temporal.Duration cannot mix signs
  if (months) {
    wall = wall.add({ months })
  }

  if (days) {
    wall = wall.add({ days })
  }

  if (time) {
    wall = wall.add({ milliseconds: time })
  }

  return wall
}

/** `Date`'s TimeClip: truncates and turns out-of-range values into NaN */
export function clipEpoch(ms: number) {
  return new Date(ms).getTime()
}
