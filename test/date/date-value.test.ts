// @vitest-environment node
import { klona } from 'klona'
import { cloneDeep, isEqual } from 'lodash-es'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { reactive, ref } from 'vue'

import { $date, $duration, isDateValue } from '../../shared/utils/$date'
import { DateValue } from '../../shared/date/date-value'
import { dayjs as realDayjs } from './reference-dayjs'

const ORIGINAL_TZ = process.env.TZ

beforeAll(() => {
  process.env.TZ = 'Europe/Prague'
})

afterAll(() => {
  process.env.TZ = ORIGINAL_TZ
})

describe('$date in app code', () => {
  it('works inside Vue reactivity without being proxied', () => {
    const state = reactive({ date: $date('2024-08-19 12:00') })
    const single = ref($date('2024-08-19 12:00'))

    expect(state.date.format('DD.MM.YYYY HH:mm')).toBe('19.08.2024 12:00')
    expect(single.value.add(1, 'day').format('YYYY-MM-DD')).toBe('2024-08-20')
    expect(state.date).toBeInstanceOf(DateValue)
  })

  it('survives klona, lodash cloneDeep and isEqual', () => {
    const date = $date('2024-08-19 12:00')
    const cloned = klona({ date })
    const deep = cloneDeep({ date })

    expect(cloned.date.format()).toBe(date.format())
    expect(deep.date.format()).toBe(date.format())
    expect(isEqual(date, $date('2024-08-19 12:00'))).toBe(true)
    expect(isEqual(date, $date('2024-08-19 12:01'))).toBe(false)
  })

  it('compares, subtracts and serializes like dayjs', () => {
    const a = $date('2024-08-19 12:00')
    const b = $date('2024-08-19 13:00')

    expect(a < b).toBe(true)
    expect(+b - +a).toBe(3_600_000)
    expect(JSON.stringify({ a })).toBe('{"a":"2024-08-19T10:00:00.000Z"}')
    expect(JSON.stringify({ invalid: $date(null) })).toBe('{"invalid":null}')
    expect(`${a}`).toBe('Mon, 19 Aug 2024 10:00:00 GMT')
  })

  it('reads a date from a leftover dayjs import, and isDateValue recognizes $date', () => {
    const foreign = realDayjs('2024-08-19 12:00')

    expect($date(foreign as any).format('YYYY-MM-DD HH:mm')).toBe('2024-08-19 12:00')
    expect(isDateValue($date())).toBe(true)
    expect(isDateValue(new Date())).toBe(false)
    expect(isDateValue(foreign)).toBe(false)
  })

  it('reads in UTC and in a zone from the statics', () => {
    expect($date.utc('2024-08-19 12:00').format()).toBe('2024-08-19T12:00:00Z')
    expect($date.tz('2024-08-19 12:00', 'America/New_York').toISOString()).toBe('2024-08-19T16:00:00.000Z')
    expect($date.unix(1_724_068_800).toISOString()).toBe('2024-08-19T12:00:00.000Z')
  })

  it('keeps `{ utc: undefined }` as UTC', () => {
    expect($date('2024-08-19', { utc: undefined }).isUTC()).toBe(true)
    expect($date('2024-08-19', { utc: false }).isUTC()).toBe(false)
  })

  it('hands over to Temporal', () => {
    const date = $date('2024-08-19 12:00').tz('America/New_York')

    expect(date.toZonedDateTime().toString()).toBe('2024-08-19T06:00:00-04:00[America/New_York]')
    expect(date.toPlainDate().toString()).toBe('2024-08-19')
  })

  it('reads durations as dayjs did', () => {
    expect($duration(90, 'minute').as('hour')).toBe(1.5)
    expect($duration({ hours: 1, minutes: 30 }).format('HH:mm')).toBe('01:30')
    expect($date('2024-08-19 12:00').add($duration(1, 'day')).format('YYYY-MM-DD HH:mm')).toBe('2024-08-20 12:00')
  })
})
