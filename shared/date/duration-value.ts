import { normalizeUnit } from './units'

const MS_SECOND = 1000
const MS_MINUTE = 60 * MS_SECOND
const MS_HOUR = 60 * MS_MINUTE
const MS_DAY = 24 * MS_HOUR
const MS_WEEK = 7 * MS_DAY
const MS_YEAR = 365 * MS_DAY
const MS_MONTH = MS_YEAR / 12

const unitToMs = {
  years: MS_YEAR,
  months: MS_MONTH,
  weeks: MS_WEEK,
  days: MS_DAY,
  hours: MS_HOUR,
  minutes: MS_MINUTE,
  seconds: MS_SECOND,
  milliseconds: 1,
} as const

type DurationPart = keyof typeof unitToMs

export type DurationUnitType
  = | 'millisecond' | 'second' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year'
    | 'milliseconds' | 'seconds' | 'minutes' | 'hours' | 'days' | 'weeks' | 'months' | 'years'
    | 'ms' | 's' | 'm' | 'h' | 'd' | 'w' | 'M' | 'y' | 'date' | 'dates' | 'D'

export type DurationUnitsObject = Partial<Record<DurationPart | Exclude<DurationUnitType, 'D' | 'date' | 'dates'>, number>>

const ISO_DURATION = /^([-+])?P(?:([-+]?[0-9,.]*)Y)?(?:([-+]?[0-9,.]*)M)?(?:([-+]?[0-9,.]*)W)?(?:([-+]?[0-9,.]*)D)?(?:T(?:([-+]?[0-9,.]*)H)?(?:([-+]?[0-9,.]*)M)?(?:([-+]?[0-9,.]*)S)?)?$/
const FORMAT_TOKENS = /\[([^\]]+)\]|YYYY|YY|Y|M{1,2}|D{1,2}|H{1,2}|m{1,2}|s{1,2}|SSS/g

function toPart(unit: string) {
  return `${normalizeUnit(unit)}s` as DurationPart
}

function truncate(value: number) {
  return value < 0 ? Math.ceil(value) : Math.floor(value)
}

function pad(value: number | undefined, length: number) {
  const text = String(value)

  return text.length >= length ? text : text.padStart(length, '0')
}

/**
 * A length of time, as dayjs' `duration` plugin: a number of milliseconds with fixed unit sizes
 * (a 365-day year, a month of 1/12 year). `Temporal.Duration` is not used here, because it rejects
 * fractions and needs a reference date for months, while the apps rely on the fixed sizes.
 */
export class GentlDuration {
  $ms = 0
  $d: Partial<Record<DurationPart, number>> = {}
  readonly __v_skip = true

  constructor(input?: number | string | DurationUnitsObject, unit?: DurationUnitType) {
    if (unit) {
      this.$ms = (input as number) * unitToMs[toPart(unit)]
      this.fromMilliseconds()
    } else if (input === undefined || typeof input === 'number') {
      this.$ms = input ?? 0
      this.fromMilliseconds()
    } else if (typeof input === 'object') {
      for (const [key, value] of Object.entries(input)) {
        this.$d[toPart(key)] = value
      }

      this.fromParts()
    } else if (typeof input === 'string') {
      const match = input.match(ISO_DURATION)

      if (match) {
        const [years, months, weeks, days, hours, minutes, seconds] = match.slice(2).map(value => {
          return value != null ? Number(value) : 0
        })

        this.$d = { years, months, weeks, days, hours, minutes, seconds }
        this.fromParts()
      } else {
        // Unreadable: NaN in every `as`, 0 in every part, as in dayjs
        this.$ms = Number.NaN
      }
    }
  }

  private fromParts() {
    this.$ms = Object.entries(this.$d).reduce((total, [part, value]) => {
      return total + (value || 0) * unitToMs[part as DurationPart]
    }, 0)
  }

  private fromMilliseconds() {
    let ms = this.$ms

    this.$d = {}

    for (const part of ['years', 'months', 'days', 'hours', 'minutes', 'seconds'] as const) {
      this.$d[part] = truncate(ms / unitToMs[part])
      ms %= unitToMs[part]
    }

    this.$d.milliseconds = ms
  }

  private wrap(ms: number) {
    return new GentlDuration(ms)
  }

  as(unit: DurationUnitType) {
    return this.$ms / unitToMs[toPart(unit)]
  }

  get(unit: DurationUnitType) {
    const part = toPart(unit)
    let value: number | undefined

    if (part === 'milliseconds') {
      value = this.$ms % 1000
    } else if (part === 'weeks') {
      value = truncate(this.$ms / MS_WEEK)
    } else {
      value = this.$d[part]
    }

    // Also turns -0 into 0
    return value || 0
  }

  add(input: number | GentlDuration | DurationUnitsObject | string, unit?: DurationUnitType, isSubtract?: boolean) {
    let other: number

    if (unit) {
      other = (input as number) * unitToMs[toPart(unit)]
    } else if (input instanceof GentlDuration) {
      other = input.$ms
    } else {
      other = new GentlDuration(input).$ms
    }

    return this.wrap(this.$ms + other * (isSubtract ? -1 : 1))
  }

  subtract(input: number | GentlDuration | DurationUnitsObject | string, unit?: DurationUnitType) {
    return this.add(input, unit, true)
  }

  format(template = 'YYYY-MM-DDTHH:mm:ss') {
    const d = this.$d
    const values: Record<string, unknown> = {
      Y: d.years,
      YY: pad(d.years, 2),
      YYYY: pad(d.years, 4),
      M: d.months,
      MM: pad(d.months, 2),
      D: d.days,
      DD: pad(d.days, 2),
      H: d.hours,
      HH: pad(d.hours, 2),
      m: d.minutes,
      mm: pad(d.minutes, 2),
      s: d.seconds,
      ss: pad(d.seconds, 2),
      SSS: pad(d.milliseconds, 3),
    }

    return template.replace(FORMAT_TOKENS, (match, escaped) => escaped || String(values[match]))
  }

  toISOString() {
    const part = (value: number | undefined, suffix: string) => {
      if (!value) {
        return { negative: false, text: '' }
      }

      return { negative: value < 0, text: `${Math.abs(value)}${suffix}` }
    }

    const d = this.$d
    let seconds = d.seconds || 0

    if (d.milliseconds) {
      seconds = Math.round((seconds + d.milliseconds / 1000) * 1000) / 1000
    }

    const Y = part(d.years, 'Y')
    const M = part(d.months, 'M')
    const D = part((+d.days! || 0) + (d.weeks ? d.weeks * 7 : 0), 'D')
    const H = part(d.hours, 'H')
    const m = part(d.minutes, 'M')
    const S = part(seconds, 'S')
    const negative = [Y, M, D, H, m, S].some(value => value.negative)
    const T = H.text || m.text || S.text ? 'T' : ''
    const result = `${negative ? '-' : ''}P${Y.text}${M.text}${D.text}${T}${H.text}${m.text}${S.text}`

    return result === 'P' || result === '-P' ? 'P0D' : result
  }

  toJSON() {
    return this.toISOString()
  }

  clone() {
    // An unreadable duration clones to zero, as in dayjs
    return new GentlDuration(Number.isNaN(this.$ms) ? undefined : this.$ms)
  }

  valueOf() {
    return this.$ms
  }

  milliseconds() {
    return this.get('milliseconds')
  }

  seconds() {
    return this.get('seconds')
  }

  minutes() {
    return this.get('minutes')
  }

  hours() {
    return this.get('hours')
  }

  days() {
    return this.get('days')
  }

  weeks() {
    return this.get('weeks')
  }

  months() {
    return this.get('months')
  }

  years() {
    return this.get('years')
  }

  asMilliseconds() {
    return this.as('milliseconds')
  }

  asSeconds() {
    return this.as('seconds')
  }

  asMinutes() {
    return this.as('minutes')
  }

  asHours() {
    return this.as('hours')
  }

  asDays() {
    return this.as('days')
  }

  asWeeks() {
    return this.as('weeks')
  }

  asMonths() {
    return this.as('months')
  }

  asYears() {
    return this.as('years')
  }
}

export function isDuration(value: unknown): value is GentlDuration {
  return value instanceof GentlDuration
}
