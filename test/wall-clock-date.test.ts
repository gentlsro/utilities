import { afterAll, describe, expect, it } from 'vitest'
import { useDateUtils } from '../app/composables/useDateUtils'
import { formatValue } from '../app/utils/format-value'
import { toZonedDateTime } from '../shared/utils/date'
import { isSerializedInstant, isWallClockDate } from '../shared/utils/is-wall-clock-date'

/**
 * A browser east of the server hydrating the server's text: the browser runs
 * in Tokyo and formats in the server's zone (Prague) until it has mounted.
 * A string without a zone must read the same as the server did, while an
 * instant moves to the server's zone.
 */
const ORIGINAL_TZ = process.env.TZ
process.env.TZ = 'Asia/Tokyo'

afterAll(() => {
  process.env.TZ = ORIGINAL_TZ
})

const SERVER_ZONE = 'Europe/Prague'
const { formatDate } = useDateUtils({ localeIso: 'cs-CZ' })

function normalize(text: unknown) {
  return String(text).replace(/\s+/g, ' ')
}

describe('isWallClockDate', () => {
  it.each([
    '2026-06-15',
    ' 2026-06-15T14:30 ',
    '2026-06-15 14:30:00',
    '2026-06-15T14:30:00.000',
    '15.06.2026',
    '06/15/2026 02:30 PM',
  ])('reads %j as a wall-clock date', value => {
    expect(isWallClockDate(value)).toBe(true)
  })

  it.each([
    '2026-06-15T14:30:00Z',
    '2026-06-15T23:30:00.000z',
    '2026-06-15T14:30+02:00',
    '2026-06-15T14:30:00-0500',
    '2026-06-15T14:30:00.000+09',
    '2026-06-15 14:30:00 UTC',
  ])('reads %j as an instant', value => {
    expect(isWallClockDate(value)).toBe(false)
  })

  it.each([
    ['a number', Date.parse('2026-06-15T14:30:00Z')],
    ['a Date', new Date('2026-06-15T14:30:00Z')],
    ['a ZonedDateTime', toZonedDateTime('2026-06-15T14:30:00Z')],
    ['a PlainDate', Temporal.PlainDate.from('2026-06-15')],
    ['nothing', undefined],
  ])('reads %s as no wall-clock string', (_, value) => {
    expect(isWallClockDate(value)).toBe(false)
  })
})

describe('isSerializedInstant', () => {
  it.each([
    ['a number', Date.parse('2026-06-15T14:30:00Z')],
    ['a string with a zone', '2026-06-15T14:30:00Z'],
    ['a string with an offset', ' 2026-06-15T14:30+02:00 '],
  ])('reads %s as a serialized instant', (_, value) => {
    expect(isSerializedInstant(value)).toBe(true)
  })

  it.each([
    ['a string without a zone', '2026-06-15T14:30'],
    ['a date', '2026-06-15'],
    ['a Date', new Date('2026-06-15T14:30:00Z')],
    ['a ZonedDateTime', toZonedDateTime('2026-06-15T14:30:00Z')],
    ['a PlainDate', Temporal.PlainDate.from('2026-06-15')],
    ['nothing', undefined],
  ])('reads %s as no serialized instant', (_, value) => {
    expect(isSerializedInstant(value)).toBe(false)
  })
})

describe('formatDate in another zone', () => {
  it('runs east of the server zone', () => {
    expect(new Date('2026-06-15T00:00:00Z').getTimezoneOffset()).toBe(-540)
    expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo')
  })

  it('shows a date without a zone as written', () => {
    expect(formatDate('2026-06-15', 'short', SERVER_ZONE)).toBe('15.06.2026')
    expect(formatDate('2026-06-15', 'short', SERVER_ZONE)).toBe(formatDate('2026-06-15', 'short'))
  })

  it('shows a datetime without a zone as written', () => {
    expect(normalize(formatDate('2026-06-15T14:30', 'long', SERVER_ZONE))).toBe('15.06.2026 14:30')
    expect(formatDate('2026-06-15T14:30', 'long', SERVER_ZONE)).toBe(formatDate('2026-06-15T14:30', 'long'))
    expect(formatDate('2026-06-15T14:30', 'HH:mm', SERVER_ZONE)).toBe('14:30')
  })

  it('shows an instant in that zone', () => {
    // 23:30 UTC is the 16th in Prague and Tokyo, and the 15th in New York
    expect(formatDate('2026-06-15T23:30:00.000Z', 'short', SERVER_ZONE)).toBe('16.06.2026')
    expect(formatDate('2026-06-15T23:30:00.000Z', 'short', 'America/New_York')).toBe('15.06.2026')
    expect(normalize(formatDate('2026-06-15T14:30:00Z', 'long', SERVER_ZONE))).toBe('15.06.2026 16:30')
  })
})

describe('a local date built on each side', () => {
  // Tokyo's midnight of the 15th is still the 14th in Prague. The server
  // builds its own midnight, so moving this one to the server zone would
  // show the 14th where the server rendered the 15th
  const localMidnight = toZonedDateTime('2026-06-15')!.startOfDay()

  it('shows a Date or ZonedDateTime in the current zone', () => {
    expect(formatDate(localMidnight, 'short', SERVER_ZONE)).toBe('15.06.2026')
    expect(formatDate(new Date(localMidnight.epochMilliseconds), 'short', SERVER_ZONE)).toBe('15.06.2026')
    expect(formatDate(localMidnight, 'DD.MM.YYYY', SERVER_ZONE)).toBe('15.06.2026')
    expect(formatDate(Temporal.PlainDate.from('2026-06-15'), 'short', SERVER_ZONE)).toBe('15.06.2026')
  })

  it('still moves the same instant as a timestamp', () => {
    expect(formatDate(localMidnight.epochMilliseconds, 'short', SERVER_ZONE)).toBe('14.06.2026')
  })

  it('shows a Date or ZonedDateTime in the current zone in formatValue', () => {
    const options = { dataType: 'date', localeIso: 'cs-CZ', timeZone: SERVER_ZONE } as const

    expect(formatValue(localMidnight, undefined, options)).toBe('15.06.2026')
    expect(formatValue(new Date(localMidnight.epochMilliseconds), undefined, { ...options, dateFormat: 'YYYY-MM-DD' }))
      .toBe('2026-06-15')
    expect(formatValue(localMidnight.epochMilliseconds, undefined, { ...options, dateFormat: 'YYYY-MM-DD' }))
      .toBe('2026-06-14')
  })
})

describe('formatValue in another zone', () => {
  it('shows a datetime without a zone as written', () => {
    const options = { dataType: 'datetime', localeIso: 'cs-CZ' } as const

    expect(normalize(formatValue('2026-06-15T14:30', undefined, { ...options, timeZone: SERVER_ZONE })))
      .toBe(normalize(formatValue('2026-06-15T14:30', undefined, options)))
  })

  it('applies the zone to an instant only, also with a date format', () => {
    const options = { dataType: 'date', dateFormat: 'YYYY-MM-DD HH:mm', timeZone: SERVER_ZONE } as const

    expect(formatValue('2026-06-15T14:30', undefined, options)).toBe('2026-06-15 14:30')
    expect(formatValue('2026-06-15T14:30:00Z', undefined, options)).toBe('2026-06-15 16:30')
  })
})
