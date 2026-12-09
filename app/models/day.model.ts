import { isBetweenDates, localTimeZone, today, toPlainDate } from '../../shared/utils/date'

export class Day {
  dateString: string
  dayOfWeek: number
  dayOfMonth: number
  isHoliday: boolean
  isWeekend: boolean
  isNotCurrent: boolean
  daysInMonth: number
  dateObj: Temporal.PlainDate

  useUtc: boolean

  /**
   * The calendar date (`YYYY-MM-DD`) that counts as today. Without it, today
   * is read in the zone the code runs in each time `isToday` is read.
   */
  today?: string

  [key: string]: unknown

  get isToday() {
    /**
     * Compared as calendar dates: `dateString` is the date this day represents
     * (`utc` days represent UTC dates), while "today" is always the day the
     * user is living in ~ UTC "now" is a different day for part of every day.
     */
    return this.dateString === (this.today ?? today().toString())
  }

  get dateValue() {
    return this.dateObj.toZonedDateTime(this.useUtc ? 'UTC' : localTimeZone()).epochMilliseconds
  }

  get isEdge() {
    // ENHANCEMENT: firstDayOfWeek
    return {
      start: {
        week: this.dayOfWeek === 1,
        month: this.dayOfMonth === 1,
      },
      end: {
        week: this.dayOfWeek === 0,
        month: this.dayOfMonth === this.daysInMonth,
      },
    }
  }

  constructor(
    date: Datetime,
    period: Period,
    options: {
      useUtc?: boolean
      holidays?: Record<string, boolean>
      extraObj?: Record<string, unknown>

      /**
       * Today's calendar date, for a calendar shown in another zone than the
       * one the code runs in, such as the server's zone while hydrating
       */
      today?: string
    } = {},
  ) {
    const { holidays = {}, extraObj = {}, useUtc = true, today: todayDate } = options
    const plainDate = toPlainDate(date, { utc: useUtc })

    if (!plainDate) {
      throw new RangeError(`Invalid calendar date: ${String(date)}`)
    }

    this.dateObj = plainDate
    this.dateString = plainDate.toString()
    this.dayOfMonth = plainDate.day
    this.daysInMonth = plainDate.daysInMonth
    this.dayOfWeek = plainDate.dayOfWeek % 7
    this.isWeekend = this.dayOfWeek === 0 || this.dayOfWeek === 6
    this.useUtc = useUtc
    this.today = todayDate

    this.isHoliday = !!holidays[this.dateString]
    this.isNotCurrent = !isBetweenDates(plainDate, period.periodStart, period.periodEnd, '[]')

    Object.keys(extraObj).forEach(key => {
      this[key] = extraObj[key]
    })
  }
}
