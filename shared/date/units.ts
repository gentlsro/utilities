type UnitShort = 'd' | 'D' | 'M' | 'y' | 'h' | 'm' | 's' | 'ms'
type UnitLong = 'millisecond' | 'second' | 'minute' | 'hour' | 'day' | 'month' | 'year' | 'date'

/** Units of `get`, `set` and `diff`, as dayjs' `UnitType` */
export type UnitType = UnitLong | `${UnitLong}s` | UnitShort

/** Units of `startOf`, `isSame` and friends, as dayjs' `OpUnitType` */
export type OpUnitType = UnitType | 'week' | 'weeks' | 'w'

/** `OpUnitType` with quarters, as dayjs' `QUnitType` */
export type QUnitType = UnitType | 'quarter' | 'quarters' | 'Q'

/** Units of `add` and `subtract`, as dayjs' `ManipulateType` (with quarters) */
export type ManipulateType = Exclude<OpUnitType, 'date' | 'dates'> | 'quarter' | 'quarters' | 'Q'

/** Every unit `startOf` and `endOf` take */
export type StartOfUnit = OpUnitType | QUnitType | 'isoWeek'

const SHORT_UNITS: Record<string, string> = {
  M: 'month',
  y: 'year',
  w: 'week',
  d: 'day',
  D: 'date',
  h: 'hour',
  m: 'minute',
  s: 'second',
  ms: 'millisecond',
  Q: 'quarter',
}

/**
 * dayjs' unit normalization: `'d'` is `'day'`, `'days'` is `'day'`, `'isoWeek'` is `'isoweek'`.
 * A unit it does not know stays as written, and most methods then treat it as milliseconds.
 */
export function normalizeUnit(unit?: string) {
  if (!unit) {
    return ''
  }

  return SHORT_UNITS[unit] ?? String(unit).toLowerCase().replace(/s$/, '')
}
