// @vitest-environment node
import { writeFileSync } from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'

import { $date, $duration, dayjs as compat } from '../../shared/utils/$date'
import { $dateDayjs, $durationDayjs, dayjs } from './reference-dayjs'
import { KNOWN_DIFFERENCES } from './known-differences'

/**
 * Runs the dayjs API the apps use against dayjs itself and the Temporal-backed `$date`, in several
 * process zones and in local, UTC and named-zone modes. Every difference must be listed in
 * `known-differences.ts` with its reason (they are the migration notes), and every listed
 * difference must still occur, so the list never goes stale.
 */

const ORIGINAL_TZ = process.env.TZ

afterAll(() => {
  process.env.TZ = ORIGINAL_TZ
})

/** Process zones: northern and southern DST, a 30-minute DST, half-hour and no-DST offsets, UTC */
const PROCESS_ZONES = ['Europe/Prague', 'America/New_York', 'America/Santiago', 'Australia/Lord_Howe', 'Asia/Kolkata', 'UTC']

/** Zones for `.tz()` */
const TZ_ZONES = ['Europe/Prague', 'America/New_York']

/** Instants near DST changes of the zones above, month ends, a leap day and ordinary days */
const INSTANTS = [
  '2024-01-15T09:30:15.123Z',
  '2024-02-29T23:59:59.999Z',
  '2024-03-10T06:30:00.000Z', // New York spring forward
  '2024-03-31T00:30:00.000Z', // Prague spring forward
  '2024-03-31T01:30:00.000Z',
  '2024-04-06T15:30:00.000Z', // Lord Howe fall back
  '2024-04-07T03:30:00.000Z', // Santiago fall back
  '2024-09-07T03:30:00.000Z', // Santiago spring forward (no midnight)
  '2024-10-27T00:30:00.000Z', // Prague fall back, first 02:30
  '2024-10-27T01:30:00.000Z', // Prague fall back, second 02:30
  '2024-11-03T05:30:00.000Z', // New York fall back
  '2024-12-31T23:00:00.000Z',
  '2025-01-31T12:00:00.000Z',
  '2023-01-01T00:00:00.000Z',
  '2026-06-15T22:45:00.000Z',
  '1999-12-31T23:59:59.000Z',
].map(value => Date.parse(value))

const UNITS = [undefined, 'year', 'quarter', 'month', 'week', 'isoWeek', 'day', 'date', 'hour', 'minute', 'second', 'millisecond', 'd', 'M', 'y', 'days', 'Q', 'w'] as const
const ADD_UNITS = [undefined, 'year', 'quarter', 'month', 'week', 'day', 'hour', 'minute', 'second', 'millisecond', 'd', 'M', 'h', 'ms', 'isoWeek', 'date'] as const
const AMOUNTS = [-13, -1, 0, 1, 1.5, 2.6, 7, 25, 400]
const SET_UNITS = ['year', 'month', 'date', 'day', 'hour', 'minute', 'second', 'millisecond', 'D', 'M', 'week'] as const
const SET_VALUES = [-1, 0, 1, 7, 12, 13, 24, 31, 32, 60, 1000]
const SET_YEARS = [1850, 1970, 1999, 2000, 2023, 2024.5, 2100]
const DIFF_UNITS = [undefined, 'year', 'quarter', 'month', 'week', 'day', 'hour', 'minute', 'second', 'd', 'M', 'days'] as const
const FORMAT = 'YYYY YY M MM MMM MMMM D DD d dd ddd dddd H HH h hh a A m mm s ss SSS Z ZZ [YYYY escaped] Y Do X'

type AnyDate = any
type Mode = { name: string, make: (date: AnyDate) => AnyDate }

const MODES: Mode[] = [
  { name: 'local', make: date => date },
  { name: 'utc', make: date => date.utc() },
  ...TZ_ZONES.map(zone => ({ name: `tz:${zone}`, make: (date: AnyDate) => date.tz(zone) })),
]

type Case = { zone: string, mode: string, op: string, input: string }
type Mismatch = Case & { expected: string, actual: string }

function serialize(value: unknown): string {
  if (value && typeof value === 'object' && 'isValid' in value && 'format' in value) {
    const date = value as AnyDate

    return date.isValid()
      ? `${date.valueOf()}|${date.format('YYYY-MM-DDTHH:mm:ss.SSSZ')}|${date.isUTC()}`
      : 'invalid'
  }

  if (typeof value === 'number') {
    return Number.isNaN(value) ? 'NaN' : String(Object.is(value, -0) ? 0 : Math.round(value * 1e9) / 1e9)
  }

  return String(value)
}

function run(fn: () => unknown) {
  try {
    return serialize(fn())
  } catch (error) {
    return `throws ${(error as Error).name}`
  }
}

/** Operations on one date (and a second one for comparisons), the same for both libraries */
function operations(other: (date: AnyDate) => AnyDate): Array<[string, (date: AnyDate) => unknown]> {
  const ops: Array<[string, (date: AnyDate) => unknown]> = [
    ['valueOf', d => d.valueOf()],
    ['unix', d => d.unix()],
    ['year', d => d.year()],
    ['month', d => d.month()],
    ['date', d => d.date()],
    ['day', d => d.day()],
    ['hour', d => d.hour()],
    ['minute', d => d.minute()],
    ['second', d => d.second()],
    ['millisecond', d => d.millisecond()],
    ['utcOffset', d => d.utcOffset()],
    ['isUTC', d => d.isUTC()],
    ['isoWeek', d => d.isoWeek()],
    ['isoWeekday', d => d.isoWeekday()],
    ['isoWeekYear', d => d.isoWeekYear()],
    ['dayOfYear', d => d.dayOfYear()],
    ['quarter', d => d.quarter()],
    ['daysInMonth', d => d.daysInMonth()],
    ['toISOString', d => d.toISOString()],
    ['toJSON', d => d.toJSON()],
    ['toString', d => d.toString()],
    ['toDate', d => d.toDate().getTime()],
    ['format()', d => d.format()],
    ['format(all)', d => d.format(FORMAT)],
    ['clone', d => d.clone()],
    ['local', d => d.local()],
    ['utc(keepLocalTime)', d => d.utc(true)],
    ['tz(Asia/Tokyo)', d => d.tz('Asia/Tokyo')],
    ['tz(Europe/Prague, keepLocalTime)', d => d.tz('Europe/Prague', true)],
    ['isoWeek(1)', d => d.isoWeek(1)],
    ['isoWeekday(7)', d => d.isoWeekday(7)],
    ['quarter(4)', d => d.quarter(4)],
    ['dayOfYear(60)', d => d.dayOfYear(60)],
  ]

  for (const unit of UNITS) {
    ops.push([`startOf(${unit})`, d => d.startOf(unit)])
    ops.push([`endOf(${unit})`, d => d.endOf(unit)])
    ops.push([`isSame(other, ${unit})`, d => d.isSame(other(d), unit)])
    ops.push([`isBefore(other, ${unit})`, d => d.isBefore(other(d), unit)])
    ops.push([`isAfter(other, ${unit})`, d => d.isAfter(other(d), unit)])
    ops.push([`isSameOrBefore(other, ${unit})`, d => d.isSameOrBefore(other(d), unit)])
    ops.push([`isSameOrAfter(other, ${unit})`, d => d.isSameOrAfter(other(d), unit)])
    ops.push([`isBetween(other, +1d, ${unit}, [])`, d => d.isBetween(other(d), other(d).add(1, 'day'), unit, '[]')])
  }

  for (const unit of ADD_UNITS) {
    for (const amount of AMOUNTS) {
      ops.push([`add(${amount}, ${unit})`, d => d.add(amount, unit)])
      ops.push([`subtract(${amount}, ${unit})`, d => d.subtract(amount, unit)])
    }
  }

  for (const unit of SET_UNITS) {
    // Years 0-99 are not compared: dayjs' month lengths went through `new Date(year, ...)`, which reads them as 19xx
    for (const value of unit === 'year' ? SET_YEARS : SET_VALUES) {
      ops.push([`set(${unit}, ${value})`, d => d.set(unit, value)])
    }
  }

  for (const unit of DIFF_UNITS) {
    ops.push([`diff(other, ${unit})`, d => d.diff(other(d), unit)])
    ops.push([`diff(other, ${unit}, true)`, d => d.diff(other(d), unit, true)])
  }

  return ops
}

/** The second date of comparisons: two ways of reaching nearby instants */
const OTHERS: Array<[string, (date: AnyDate) => AnyDate]> = [
  ['+38d 5h', d => d.clone().add(38 * 24 + 5, 'hour')],
  ['-400d', d => d.clone().subtract(400 * 24, 'hour')],
]

function check(mismatches: Mismatch[], c: Case, expected: string, actual: string) {
  if (expected !== actual) {
    mismatches.push({ ...c, expected, actual })
  }
}

function compareDates(zone: string, mismatches: Mismatch[]) {
  for (const instant of INSTANTS) {
    for (const mode of MODES) {
      for (const [otherName, other] of OTHERS) {
        for (const [op, fn] of operations(other)) {
          // Most operations do not use the second date: run them once
          if (otherName !== OTHERS[0]![0] && !op.includes('other')) {
            continue
          }

          const input = new Date(instant).toISOString() + (op.includes('other') ? ` ${otherName}` : '')
          const expected = run(() => fn(mode.make(dayjs(instant))))
          const actual = run(() => fn(mode.make($date(instant))))

          check(mismatches, { zone, mode: mode.name, op, input }, expected, actual)
        }
      }
    }
  }
}

/** Strings, numbers and dates `$date` reads, with and without `{ utc }` */
const PARSE_INPUTS: unknown[] = [
  // `undefined` (now) is checked apart, as the two calls are a millisecond apart
  null,
  '',
  '2024',
  '2024-08',
  '2024-08-19',
  '2024-8-9',
  '20240819',
  '2024/08/19',
  '2024-08-19 12:30',
  '2024-08-19T12:30:45',
  '2024-08-19T12:30:45.123',
  '2024-08-19T12:30:45.123456',
  '2024-08-19 12:30:45.5',
  '2024-08-19T12:30:45Z',
  '2024-08-19T12:30:45.000Z',
  '2024-08-19T12:30:45+02:00',
  '2024-08-19 12:30:45+0530',
  '2024-02-30',
  '2024-13-01',
  '2024-00-10',
  '2024-03-31 02:30', // Prague gap
  '2024-10-27 02:30', // Prague overlap
  '2024-03-10 02:30', // New York gap
  '2024-09-08 00:00', // Santiago, no midnight
  '2020-01-01 12:00 ',
  '08/19/2026',
  '8/19/2026 12:00',
  'Aug 19 2026',
  'Mon, 19 Aug 2024 12:00:00 GMT',
  'not a date',
  0,
  1724070645123,
  -86400000,
  1.5,
  Number.NaN,
  new Date(Date.UTC(2024, 7, 19, 12)),
  new Date(Number.NaN),
]

/** Format parsing: input, format, strict */
const FORMAT_INPUTS: Array<[unknown, string | string[], boolean?]> = [
  ['19.08.2024', 'DD.MM.YYYY'],
  ['19.08.2024', 'DD.MM.YYYY', true],
  ['9.8.2024', 'D.M.YYYY'],
  ['9.8.2024', 'DD.MM.YYYY', true],
  ['31.02.2024', 'DD.MM.YYYY'],
  ['31.02.2024', 'DD.MM.YYYY', true],
  ['08/19/2026', 'MM/DD/YYYY'],
  ['8/19/2026', 'MM/DD/YYYY'],
  ['2026-08-19 14:05', 'YYYY-MM-DD HH:mm'],
  ['14:05', 'HH:mm'],
  ['2:05 PM', 'h:mm A'],
  ['12:05 am', 'h:mm a'],
  ['19 August 2024', 'D MMMM YYYY'],
  ['19 Aug 24', 'D MMM YY'],
  ['19 Foo 24', 'D MMM YY'],
  ['2024-08-19T12:00:00+02:00', 'YYYY-MM-DDTHH:mm:ssZ'],
  ['2024-08-19 12:00:00.5', 'YYYY-MM-DD HH:mm:ss.S'],
  ['2024 Q3', 'YYYY [Q]Q'],
  ['1724070645', 'X'],
  ['1724070645123', 'x'],
  ['abc', 'DD.MM.YYYY'],
  ['', 'DD.MM.YYYY'],
  [undefined, 'DD.MM.YYYY'],
  [new Date(Date.UTC(2024, 7, 19)), 'DD.MM.YYYY'],
  ['19.08.2024', ['YYYY-MM-DD', 'DD.MM.YYYY']],
  ['bogus', ['YYYY-MM-DD', 'DD.MM.YYYY']],
  ['2024-03-31 02:30', 'YYYY-MM-DD HH:mm'],
]

function compareParsing(zone: string, mismatches: Mismatch[]) {
  for (const input of PARSE_INPUTS) {
    for (const options of [undefined, { utc: true }, { utc: false }, { utc: undefined }]) {
      const label = `${input instanceof Date ? `Date(${input.getTime()})` : JSON.stringify(input) ?? 'undefined'}`

      check(
        mismatches,
        { zone, mode: options ? `utc:${options.utc}` : 'default', op: '$date(input)', input: label },
        run(() => $dateDayjs(input, options)),
        run(() => $date(input as any, options)),
      )
    }
  }

  for (const [input, format, strict] of FORMAT_INPUTS) {
    for (const utc of [false, true]) {
      const label = `${String(input)} | ${JSON.stringify(format)} | ${strict ?? false}`

      check(
        mismatches,
        { zone, mode: utc ? 'utc' : 'local', op: '$date(input, format, strict)', input: label },
        run(() => (utc ? (dayjs as any).utc(input, format, strict) : dayjs(input as any, format, strict))),
        run(() => (utc ? compat.utc(input as any, format, strict) : $date(input as any, format, strict))),
      )
    }
  }

  // `dayjs.tz(wall time, zone)`
  for (const input of ['2024-08-19 12:30', '2024-03-31 02:30', '2024-10-27 02:30', '2024-03-10 02:30', '2024-11-03 01:30', 'nope']) {
    for (const zone of ['Europe/Prague', 'America/New_York', 'UTC']) {
      check(
        mismatches,
        { zone: process.env.TZ!, mode: `tz:${zone}`, op: 'dayjs.tz(input, zone)', input },
        run(() => (dayjs as any).tz(input, zone)),
        run(() => compat.tz(input, zone)),
      )
    }
  }

  // Strict format parsing reformats the result, and the gap hour does not survive that
  check(
    mismatches,
    { zone, mode: 'local', op: 'isValid strict', input: '2024-08-19' },
    run(() => dayjs('2024-08-19', 'YYYY-MM-DD', true).isValid()),
    run(() => $date('2024-08-19', 'YYYY-MM-DD', true).isValid()),
  )
}

const DURATION_INPUTS: Array<[string, () => [AnyDate, AnyDate]]> = [
  ['()', () => [$durationDayjs(), $duration()]],
  ['(5400000)', () => [$durationDayjs(5400000), $duration(5400000)]],
  ['(-5400000)', () => [$durationDayjs(-5400000), $duration(-5400000)]],
  ['(90061001)', () => [$durationDayjs(90061001), $duration(90061001)]],
  ['(40000000000)', () => [$durationDayjs(40000000000), $duration(40000000000)]],
  ['(15, minute)', () => [$durationDayjs(15, 'minute'), $duration(15, 'minute')]],
  ['(1.5, hours)', () => [$durationDayjs(1.5, 'hours'), $duration(1.5, 'hours')]],
  ['(1, month)', () => [$durationDayjs(1, 'month'), $duration(1, 'month')]],
  ['(1, y)', () => [$durationDayjs(1, 'y'), $duration(1, 'y')]],
  ['(2, w)', () => [$durationDayjs(2, 'w'), $duration(2, 'w')]],
  ['({ hours: 1, minutes: 30 })', () => [$durationDayjs({ hours: 1, minutes: 30 }), $duration({ hours: 1, minutes: 30 })]],
  ['({ day: 2, ms: 5 })', () => [$durationDayjs({ day: 2, ms: 5 }), $duration({ day: 2, ms: 5 })]],
  ['(P1Y2M3W4DT5H6M7S)', () => [$durationDayjs('P1Y2M3W4DT5H6M7S'), $duration('P1Y2M3W4DT5H6M7S')]],
  ['(PT0.5S)', () => [$durationDayjs('PT0.5S'), $duration('PT0.5S')]],
  ['(garbage)', () => [$durationDayjs('garbage'), $duration('garbage')]],
]

const DURATION_OPS: Array<[string, (d: AnyDate) => unknown]> = [
  ...['ms', 'second', 'minute', 'hour', 'day', 'week', 'month', 'year', 'milliseconds', 's', 'm', 'h', 'd', 'w', 'M', 'y'].map(unit => {
    return [`as(${unit})`, (d: AnyDate) => d.as(unit)] as [string, (d: AnyDate) => unknown]
  }),
  ...['milliseconds', 'seconds', 'minutes', 'hours', 'days', 'weeks', 'months', 'years'].flatMap(unit => {
    return [
      [`get(${unit})`, (d: AnyDate) => d.get(unit)],
      [`${unit}()`, (d: AnyDate) => d[unit]()],
    ] as Array<[string, (d: AnyDate) => unknown]>
  }),
  ['asHours()', d => d.asHours()],
  ['valueOf()', d => d.valueOf()],
  ['toISOString()', d => d.toISOString()],
  ['toJSON()', d => d.toJSON()],
  ['format()', d => d.format()],
  ['format(HH:mm:ss.SSS [D]D)', d => d.format('HH:mm:ss.SSS [D]D')],
  ['add(1, hour).as(ms)', d => d.add(1, 'hour').as('ms')],
  ['subtract(90, minute).as(ms)', d => d.subtract(90, 'minute').as('ms')],
  ['add(3600000).as(ms)', d => d.add(3600000).as('ms')],
  ['clone().as(ms)', d => d.clone().as('ms')],
]

function compareDurations(zone: string, mismatches: Mismatch[]) {
  for (const [input, make] of DURATION_INPUTS) {
    for (const [op, fn] of DURATION_OPS) {
      const [reference, ours] = make()

      check(mismatches, { zone, mode: 'duration', op, input }, run(() => fn(reference)), run(() => fn(ours)))
    }

    // A date plus a duration, across a DST change in the process zone
    for (const instant of [INSTANTS[3]!, INSTANTS[9]!]) {
      const [reference, ours] = make()

      check(
        mismatches,
        { zone, mode: 'local', op: 'add(duration) / subtract(duration)', input: `${new Date(instant).toISOString()} ${input}` },
        run(() => [dayjs(instant).add(reference), dayjs(instant).subtract(reference)].map(serialize).join(' ; ')),
        run(() => [$date(instant).add(ours), $date(instant).subtract(ours)].map(serialize).join(' ; ')),
      )
    }
  }
}

describe('$date tz mode', () => {
  // dayjs cannot be the reference for `.tz()` (see known-differences.ts), so tz mode is checked against
  // local mode: a date moved to a zone must behave as a local date in a process running in that zone
  for (const zone of TZ_ZONES) {
    it(`matches local mode in a process running in ${zone}`, () => {
      const results = (make: (instant: number) => AnyDate) => INSTANTS.flatMap(instant => {
        return OTHERS.flatMap(([, other]) => operations(other)
          .filter(([op]) => op !== 'local')
          .map(([op, fn]) => `${new Date(instant).toISOString()} ${op}: ${run(() => fn(make(instant)))}`))
      })

      process.env.TZ = zone
      const expected = results(instant => $date(instant))

      for (const processZone of PROCESS_ZONES.filter(other => other !== zone)) {
        process.env.TZ = processZone
        const actual = results(instant => $date(instant).tz(zone))
        const differences = actual.filter((line, index) => line !== expected[index])

        expect(differences.slice(0, 10), processZone).toEqual([])
      }
    }, 60_000)
  }
})

describe('$date parity with dayjs', () => {
  const mismatches: Mismatch[] = []

  for (const zone of PROCESS_ZONES) {
    it(`matches dayjs in ${zone}`, () => {
      process.env.TZ = zone
      compareDates(zone, mismatches)
      compareParsing(zone, mismatches)
      compareDurations(zone, mismatches)
    }, 60_000)
  }

  it('reads undefined as now', () => {
    expect(Math.abs($date().valueOf() - Date.now())).toBeLessThan(50)
    expect($date(undefined, { utc: true }).isUTC()).toBe(true)
  })

  it('differs only where known-differences.ts says, and each listed difference still occurs', () => {
    const unexplained = mismatches.filter(mismatch => !KNOWN_DIFFERENCES.some(known => known.matches(mismatch)))
    const stale = KNOWN_DIFFERENCES.filter(known => !mismatches.some(mismatch => known.matches(mismatch)))

    // PARITY_DUMP=<file> writes every unexplained difference, for working through them
    if (process.env.PARITY_DUMP) {
      writeFileSync(process.env.PARITY_DUMP, JSON.stringify(unexplained, null, 2))
    }

    expect(unexplained.slice(0, 20)).toEqual([])
    expect(stale.map(known => known.title)).toEqual([])
  })
})
