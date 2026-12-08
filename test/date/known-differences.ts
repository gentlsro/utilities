export type Mismatch = { zone: string, mode: string, op: string, input: string, expected: string, actual: string }

export type KnownDifference = {
  title: string

  /** Why `$date` differs from dayjs here; the migration notes repeat it */
  reason: string
  matches: (mismatch: Mismatch) => boolean
}

/** `valueOf|YYYY-MM-DDTHH:mm:ss.SSSZ|isUTC` of a date, as the parity suite serializes it */
function parse(serialized: string) {
  const [ms, text] = serialized.split('|')

  if (!text) {
    return undefined
  }

  const offset = text.slice(-6)
  const offsetMinutes = (offset.startsWith('-') ? -1 : 1) * (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4, 6)))

  return { ms: Number(ms), wall: text.slice(0, -6), offsetMinutes }
}

/** Instants inside a repeated (fall-back) hour, at its second occurrence, by process zone */
const SECOND_OCCURRENCES: Record<string, string> = {
  'Europe/Prague': '2024-10-27T01:30:00.000Z',
  'America/New_York': '2024-11-03T05:30:00.000Z',
  'America/Santiago': '2024-04-07T03:30:00.000Z',
  'Australia/Lord_Howe': '2024-04-06T15:30:00.000Z',
}

/**
 * Where the Temporal-backed `$date` intentionally differs from dayjs. The parity suite fails on any
 * difference missing here, and on any entry here that no longer differs.
 */
export const KNOWN_DIFFERENCES: KnownDifference[] = [
  {
    title: 'A time in the repeated hour keeps its offset',
    reason: 'After a fall-back change a wall-clock time happens twice. dayjs moved a date in the second occurrence '
      + 'back to the first one on any wall-clock operation, even add(0, \'day\'), startOf(\'hour\') or set(\'minute\', 0). '
      + '$date keeps the offset the date had whenever it is still valid, as Temporal does.',
    matches: ({ zone, mode, input, expected, actual }) => {
      const a = parse(expected)
      const b = parse(actual)

      return mode === 'local' && input.startsWith(SECOND_OCCURRENCES[zone] ?? '-') && !!a && !!b && a.wall === b.wall
    },
  },
  {
    title: 'Dates in a named zone (.tz()) follow that zone\'s DST',
    reason: 'dayjs\' .tz() kept the offset the zone had at that moment, so add, subtract, set, startOf, endOf, diff and the '
      + 'comparisons were an hour off once a result crossed a DST change, and its startOf could land on the previous day '
      + 'when the process zone changed DST that day. $date\'s tz mode is a Temporal.ZonedDateTime in that zone, and the '
      + 'suite checks that it gives the same results as local mode in a process running in that zone.',
    matches: ({ mode }) => mode.startsWith('tz:'),
  },
  {
    title: 'tz(zone, true) and utc(true) keep the wall-clock time',
    reason: 'dayjs\' keepLocalTime shifted by the offset difference measured at the original instant, so around a DST change '
      + 'it landed an hour off the requested wall-clock time. $date keeps the wall-clock time and, where that time is '
      + 'repeated in the target zone, takes the earlier instant.',
    matches: ({ op }) => op.includes('keepLocalTime'),
  },
  {
    title: 'dayjs.tz(wall time, zone) in a DST change',
    reason: 'For a skipped wall-clock time dayjs returned an object whose valueOf and format disagreed; for a repeated one it '
      + 'picked the offset the zone has today. $date moves a skipped time forward and takes the earlier instant of a '
      + 'repeated one, as Temporal\'s default disambiguation does, whatever the date of the call.',
    matches: ({ op, input }) => op === 'dayjs.tz(input, zone)' && /0[12]:30$/.test(input),
  },
  {
    title: 'A fraction of a second is a decimal fraction',
    reason: 'dayjs read the digits after the seconds as milliseconds, so \'12:30:45.5\' was 5 ms. $date reads it as half a '
      + 'second (500 ms), as ISO 8601 and Temporal do. Databases that trim trailing zeros produce such strings.',
    matches: ({ op, input }) => op === '$date(input)' && input.includes(':45.5"'),
  },
  {
    title: 'dayjs.utc(text, [formats]) parses in UTC',
    reason: 'With an array of formats, dayjs.utc parsed each format as local time and only then marked the result UTC, '
      + 'so the instant was off by the local offset. $date parses in UTC, as it does with a single format.',
    matches: ({ op, mode, input }) => op === '$date(input, format, strict)' && mode === 'utc' && input.includes('| ['),
  },
  {
    title: 'Historical offsets keep their minutes',
    reason: 'Before standard time zones (Prague before 1891, New York before 1883, Santiago until 1946), zones used local '
      + 'mean time such as +00:57:44. dayjs rounded utcOffset() to 15 minutes, so Z showed +01:00; $date shows the '
      + 'offset rounded to the minute (+00:58). The instant is the same.',
    matches: ({ expected, actual }) => {
      const a = parse(expected)
      const b = parse(actual)

      return !!a && !!b && a.ms === b.ms && a.offsetMinutes !== b.offsetMinutes && Math.abs(a.offsetMinutes - b.offsetMinutes) < 15
    },
  },
]
