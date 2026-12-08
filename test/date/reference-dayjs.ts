// The dayjs setup `$date` had before Temporal, kept only as the reference of the parity suite
import dayjs from 'dayjs/esm'
import duration from 'dayjs/esm/plugin/duration'
import customParseFormat from 'dayjs/esm/plugin/customParseFormat'
import isBetween from 'dayjs/esm/plugin/isBetween'
import isSameOrAfter from 'dayjs/esm/plugin/isSameOrAfter'
import isSameOrBefore from 'dayjs/esm/plugin/isSameOrBefore'
import isoWeek from 'dayjs/esm/plugin/isoWeek'
import dayOfYear from 'dayjs/esm/plugin/dayOfYear'
import utc from 'dayjs/esm/plugin/utc'
import timezone from 'dayjs/esm/plugin/timezone'
import quarterOfYear from 'dayjs/esm/plugin/quarterOfYear'

dayjs.extend(duration)
dayjs.extend(customParseFormat)
dayjs.extend(isBetween)
dayjs.extend(isSameOrAfter)
dayjs.extend(isSameOrBefore)
dayjs.extend(isoWeek)
dayjs.extend(dayOfYear)
dayjs.extend(utc)
dayjs.extend(timezone)
dayjs.extend(quarterOfYear)

export { dayjs }

export function $dateDayjs(date?: any, format?: any, strict?: boolean): any {
  let isUtc = false

  if (typeof format === 'object' && format !== null && 'utc' in format) {
    isUtc = format.utc ?? true
  }

  if (isUtc) {
    return (dayjs as any).utc(date, format, strict)
  }

  return dayjs(date, format, strict)
}

export const $durationDayjs = (dayjs as any).duration
