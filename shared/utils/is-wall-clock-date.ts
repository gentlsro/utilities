// `Z`, `UTC`, `GMT` or a UTC offset after the time, such as `T23:30:00.000Z`
// or `14:30+02:00`. A date alone has none, and `2026-06-15` must not read its
// day as an offset
const ZONE_AFTER_TIME = /:\d{2}(?:[.,]\d+)?\s*(?:z|utc|gmt|(?:utc|gmt)?[+-]\d{2}(?::?\d{2})?)$/i

/**
 * Whether the value is a date string without a zone, such as `2026-06-15`,
 * `2026-06-15T14:30` or `15.06.2026`: a wall-clock time, not an instant.
 * Read and formatted in one zone, it gives the same text in every zone, so
 * it is shown as written; showing it in another zone would move it.
 */
export function isWallClockDate(value: unknown): boolean {
  return typeof value === 'string' && !ZONE_AFTER_TIME.test(value.trim())
}

/**
 * Whether the value is an instant in a serialized form, a timestamp or a date
 * string with a zone such as `2026-06-15T14:30:00Z`: the same instant in every
 * zone. A `Date` or `Temporal` object is not one, because it is often built in
 * the zone the code runs in (e.g. `now()`, `today()`, or `new Date(2026, 0, 2)`).
 */
export function isSerializedInstant(value: unknown): boolean {
  return typeof value === 'number'
    || (typeof value === 'string' && ZONE_AFTER_TIME.test(value.trim()))
}
