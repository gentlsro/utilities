// Functions
import { useNumber } from './useNumber'
import type { INumberOptions } from './useNumber'

export type DurationUnit
  = | 'millisecond'
    | 'second'
    | 'minute'
    | 'hour'
    | 'day'
    | 'week'
    | 'month'
    | 'year'

export type IDurationOptions = INumberOptions & { unit?: DurationUnit }

const MS_SECOND = 1000
const MS_MINUTE = 60 * MS_SECOND
const MS_HOUR = 60 * MS_MINUTE
const MS_DAY = 24 * MS_HOUR
const MS_WEEK = 7 * MS_DAY
const MS_YEAR = 365 * MS_DAY
const MS_MONTH = MS_YEAR / 12

export const MODIFIER_BY_UNIT: Record<DurationUnit, number> = {
  millisecond: 1,
  second: MS_SECOND,
  minute: MS_MINUTE,
  hour: MS_HOUR,
  day: MS_DAY,
  week: MS_WEEK,
  month: MS_MONTH,
  year: MS_YEAR,
}

function createDurationUtils(payload: { localeIso?: string }) {
  const { localeIso } = payload ?? {}

  const { parseNumber, formatNumber } = useNumber({ localeIso })

  const formatDuration = (
    valueRef?: MaybeRefOrGetter<number | string | null>,
    options: IDurationOptions = {},
  ): { val: number, unit: IDurationOptions['unit'], formatted: string } => {
    let val = toValue(valueRef)

    if (isNil(val) || val === '') {
      return {
        val: 0,
        unit: 'second',
        formatted: '',
      }
    }

    if (typeof val !== 'number') {
      val = parseNumber(val)
    }

    return getDuration(val, options.unit)
  }

  const getDuration = (
    value: number,
    unit?: IDurationOptions['unit'],
  ): {
    val: number
    unit: IDurationOptions['unit']
    formatted: string
    formattedWithUnit: string
  } => {
    const valueAbs = Math.abs(value)

    if (!unit) {
      if (valueAbs / MS_SECOND <= 1) {
        unit = 'millisecond'
      } else if (valueAbs / MS_SECOND <= 30) {
        unit = 'second'
      } else if (valueAbs / MS_MINUTE <= 30) {
        unit = 'minute'
      } else if (valueAbs / MS_HOUR < 24) {
        unit = 'hour'
      } else {
        unit = 'day'
      }
    }

    const val = value / MODIFIER_BY_UNIT[unit]
    const formatted = formatNumber(val)
    const unitTranslated = $t(`general.${unit}`, Math.round(Math.abs(val)))

    return {
      val,
      unit,
      formatted,
      formattedWithUnit: `${formatted} ${unitTranslated}`,
    }
  }

  function getDurationHumanParts(
    value?: number | string | null,
    options: IDurationOptions = {},
  ) {
    if (isNil(value) || value === '') {
      return []
    }

    let amount = typeof value === 'number' ? value : parseNumber(value)
    if (!Number.isFinite(amount) || amount === 0) {
      return []
    }

    const sign = amount < 0 ? '-' : ''
    amount = Math.abs(amount)

    const ms = options.unit
      ? amount * MODIFIER_BY_UNIT[options.unit]
      : amount

    const units: DurationUnit[] = ['day', 'hour', 'minute', 'second']
    const parts: string[] = []
    let remaining = ms

    for (const unit of units) {
      const unitMs = MODIFIER_BY_UNIT[unit]
      const count = Math.floor(remaining / unitMs)
      if (count <= 0) {
        continue
      }

      parts.push(`${String(count).padStart(2, '0')} ${$t(`general.unit.${unit}Short`, count - 1)}`)
      remaining -= count * unitMs
    }

    if (!parts.length) {
      const count = Math.round(ms)
      parts.push(`${count} ${$t('general.millisecond', count)}`)
    }

    if (sign && parts[0]) {
      parts[0] = `${sign}${parts[0]}`
    }

    return parts
  }

  function formatDurationHuman(
    value?: number | string | null,
    options: IDurationOptions = {},
  ) {
    return getDurationHumanParts(value, options).join(' ')
  }

  return {
    formatDurationHuman,
    getDurationHumanParts,
    formatDuration,
    getDuration,
  }
}

export function useDuration(options?: { localeIso?: string }) {
  const { localeIso: providedLocaleIso } = options ?? {}

  if (providedLocaleIso) {
    return createDurationUtils({ localeIso: providedLocaleIso })
  }

  const { currentLocale } = useLocale()

  return createDurationUtils({ localeIso: currentLocale.value.code })
}
