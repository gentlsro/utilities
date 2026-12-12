import { afterAll, describe, expect, it } from 'vitest'
import { formatValue } from '../app/utils/format-value'
import { isWallClockDate } from '../shared/utils/is-wall-clock-date'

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
})

describe('formatValue in another zone', () => {
  it('applies the zone to an instant only, also with a date format', () => {
    const options = { dataType: 'date', dateFormat: 'YYYY-MM-DD HH:mm', timeZone: SERVER_ZONE } as const

    expect(formatValue('2026-06-15T14:30', undefined, options)).toBe('2026-06-15 14:30')
    expect(formatValue('2026-06-15T14:30:00Z', undefined, options)).toBe('2026-06-15 16:30')
  })
})
