// Pattern formatting and strict parsing for explicit format templates (e.g. `DD.MM.YYYY`, `YYYY-MM-DD HH:mm:ss`).
// Standard localized output uses `Intl.DateTimeFormat` directly (`useDateUtils.formatDate`).

const FORMAT_TOKENS = /\[([^\]]+)\]|YYYY|YY|M{1,4}|D{1,2}|d{1,4}|H{1,2}|h{1,2}|a|A|m{1,2}|s{1,2}|Z{1,2}|SSS/g
const PARSE_TOKENS = /\[([^\]]+)\]|YYYY|YY|MM|M|DD|D|HH|H|hh|h|mm|m|ss|[sAa]|SSS/g

type LocaleNames = {
  months: readonly string[]
  monthsShort: readonly string[]
  weekdays: readonly string[]
  weekdaysShort: readonly string[]
  weekdaysMin: readonly string[]
}

const localeNameCache = new Map<string, LocaleNames>()

function getLocaleNames(locale: string): LocaleNames {
  const cached = localeNameCache.get(locale)

  if (cached) {
    return cached
  }

  const read = (options: Intl.DateTimeFormatOptions, dates: Date[]) => {
    const formatter = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' })

    return dates.map(date => formatter.format(date))
  }

  const months = Array.from({ length: 12 }, (_, month) => new Date(Date.UTC(2021, month, 1)))
  // 2021-01-03 is a Sunday (index 0)
  const weekdays = Array.from({ length: 7 }, (_, day) => new Date(Date.UTC(2021, 0, 3 + day)))

  const names: LocaleNames = {
    months: read({ month: 'long' }, months),
    monthsShort: read({ month: 'short' }, months),
    weekdays: read({ weekday: 'long' }, weekdays),
    weekdaysShort: read({ weekday: 'short' }, weekdays),
    weekdaysMin: read({ weekday: 'narrow' }, weekdays),
  }

  localeNameCache.set(locale, names)

  return names
}

function pad(value: number, length = 2) {
  return String(value).padStart(length, '0')
}

function escapeRegex(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Formats a Temporal date/datetime with an explicit token template (`YYYY`, `MM`, `DD`, `HH`, `mm`, `ss`, `SSS`,
 * `MMM`/`MMMM`, `ddd`/`dddd`, `Z`/`ZZ`, `[escaped]`).
 */
export function formatDatePattern(
  date: Temporal.PlainDate | Temporal.PlainDateTime | Temporal.ZonedDateTime,
  template: string,
  locale = 'en',
): string {
  const { year, month, day } = date
  const hour = 'hour' in date ? date.hour : 0
  const minute = 'minute' in date ? date.minute : 0
  const second = 'second' in date ? date.second : 0
  const millisecond = 'millisecond' in date ? date.millisecond : 0
  const weekday = date.dayOfWeek % 7
  const offset = 'offset' in date ? date.offset : '+00:00'

  let names: LocaleNames | undefined
  const getNames = () => names ??= getLocaleNames(locale)

  return template.replace(FORMAT_TOKENS, (match, escaped) => {
    if (escaped) {
      return escaped
    }

    switch (match) {
      case 'YY': return String(year).slice(-2)
      case 'YYYY': return pad(year, 4)
      case 'M': return String(month)
      case 'MM': return pad(month)
      case 'MMM': return getNames().monthsShort[month - 1]!
      case 'MMMM': return getNames().months[month - 1]!
      case 'D': return String(day)
      case 'DD': return pad(day)
      case 'd': return String(weekday)
      case 'dd': return getNames().weekdaysMin[weekday]!
      case 'ddd': return getNames().weekdaysShort[weekday]!
      case 'dddd': return getNames().weekdays[weekday]!
      case 'H': return String(hour)
      case 'HH': return pad(hour)
      case 'h': return String(hour % 12 || 12)
      case 'hh': return pad(hour % 12 || 12)
      case 'a': return hour < 12 ? 'am' : 'pm'
      case 'A': return hour < 12 ? 'AM' : 'PM'
      case 'm': return String(minute)
      case 'mm': return pad(minute)
      case 's': return String(second)
      case 'ss': return pad(second)
      case 'SSS': return pad(millisecond, 3)
      case 'Z': return offset
      case 'ZZ': return offset.replace(':', '')
      default: return match
    }
  })
}

const TOKEN_PATTERNS: Record<string, string> = {
  YYYY: '(\\d{4})',
  YY: '(\\d{2})',
  MM: '(\\d{2})',
  M: '(\\d{1,2})',
  DD: '(\\d{2})',
  D: '(\\d{1,2})',
  HH: '(\\d{2})',
  H: '(\\d{1,2})',
  hh: '(\\d{2})',
  h: '(\\d{1,2})',
  mm: '(\\d{2})',
  m: '(\\d{1,2})',
  ss: '(\\d{2})',
  s: '(\\d{1,2})',
  SSS: '(\\d{1,3})',
  A: '(AM|PM)',
  a: '(am|pm)',
}

/**
 * Strictly parses `text` against an explicit format template (e.g. `DD.MM.YYYY`, `MM/DD/YYYY HH:mm`).
 * Rejects non-matching separators and non-existent calendar dates (like `2026-02-30`).
 */
export function parseDatePattern(text: string, format: string): Temporal.PlainDateTime | undefined {
  const tokens: string[] = []
  let pattern = '^'
  let lastIndex = 0

  for (const match of format.matchAll(PARSE_TOKENS)) {
    const index = match.index!

    if (index > lastIndex) {
      pattern += escapeRegex(format.slice(lastIndex, index))
    }

    if (match[1] !== undefined) {
      pattern += escapeRegex(match[1])
    } else {
      const token = match[0]
      tokens.push(token)
      pattern += TOKEN_PATTERNS[token]
    }

    lastIndex = index + match[0].length
  }

  if (lastIndex < format.length) {
    pattern += escapeRegex(format.slice(lastIndex))
  }

  pattern += '$'

  const matched = new RegExp(pattern, 'i').exec(text.trim())

  if (!matched) {
    return undefined
  }

  let year: number | undefined
  let month = 1
  let day = 1
  let hour = 0
  let minute = 0
  let second = 0
  let millisecond = 0
  let meridiem: 'am' | 'pm' | undefined
  let has12h = false

  tokens.forEach((token, idx) => {
    const raw = matched[idx + 1]!

    switch (token) {
      case 'YYYY':
        year = Number(raw)
        break
      case 'YY': {
        const num = Number(raw)
        year = num > 68 ? 1900 + num : 2000 + num
        break
      }
      case 'MM':
      case 'M':
        month = Number(raw)
        break
      case 'DD':
      case 'D':
        day = Number(raw)
        break
      case 'HH':
      case 'H':
        hour = Number(raw)
        break
      case 'hh':
      case 'h':
        hour = Number(raw)
        has12h = true
        break
      case 'mm':
      case 'm':
        minute = Number(raw)
        break
      case 'ss':
      case 's':
        second = Number(raw)
        break
      case 'SSS':
        millisecond = Number(raw.padEnd(3, '0'))
        break
      case 'A':
      case 'a':
        meridiem = raw.toLowerCase() as 'am' | 'pm'
        break
    }
  })

  if (year === undefined) {
    return undefined
  }

  if (has12h) {
    if (hour < 1 || hour > 12) {
      return undefined
    }

    if (meridiem === 'pm' && hour < 12) {
      hour += 12
    } else if (meridiem === 'am' && hour === 12) {
      hour = 0
    }
  }

  try {
    return Temporal.PlainDateTime.from(
      { year, month, day, hour, minute, second, millisecond },
      { overflow: 'reject' },
    )
  } catch {
    return undefined
  }
}
