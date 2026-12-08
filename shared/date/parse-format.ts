import { localTimeZone, wallToEpoch } from './wall-clock'
import { EN_MONTHS } from './locale-names'

/**
 * Parses `input` by a dayjs format string (dayjs' `customParseFormat`), to epoch milliseconds or NaN.
 *
 * Kept from dayjs on purpose: separators are not checked, missing parts default to today (time only)
 * or to the 1st (year and month), and out-of-range parts roll over (`31.02.2024` is 2 March).
 * Strict mode is checked by the caller, which formats the result back and compares.
 */
export function parseByFormat(input: unknown, format: string, utc: boolean): number {
  try {
    if (format === 'x' || format === 'X') {
      return new Date((format === 'X' ? 1000 : 1) * (input as number)).getTime()
    }

    if (typeof input !== 'string') {
      return Number.NaN
    }

    const time = makeParser(format)(input)

    if (time.week !== undefined) {
      // dayjs needs its `weekOfYear` plugin here, which the apps never loaded
      return Number.NaN
    }

    const { year, month, day, hours = 0, minutes = 0, seconds = 0, milliseconds = 0, offset } = time
    const now = new Date()
    const d = day || (!year && !month ? now.getDate() : 1)
    const y = year || now.getFullYear()
    let M = 0

    if (!(year && !month)) {
      M = month! > 0 ? month! - 1 : now.getMonth()
    }

    const fields = { year: y, month: M, day: d, hour: hours, minute: minutes, second: seconds, millisecond: milliseconds }

    if (offset !== undefined) {
      return wallToEpoch('UTC', { ...fields, millisecond: milliseconds + offset * 60 * 1000 })
    }

    return wallToEpoch(utc ? 'UTC' : localTimeZone(), fields)
  } catch {
    return Number.NaN
  }
}

type ParsedTime = {
  year?: number
  month?: number
  day?: number
  hours?: number
  minutes?: number
  seconds?: number
  milliseconds?: number
  week?: number
  afternoon?: boolean

  /** Minutes to add to the parsed wall time to reach UTC */
  offset?: number
}

type Expression = [RegExp, (this: ParsedTime, input: string) => void]

// dayjs' customParseFormat token pattern, kept as is so token order and matching stay the same
// eslint-disable-next-line regexp/prefer-character-class, regexp/optimal-quantifier-concatenation
const formattingTokens = /(\[[^[]*\])|([-_:/.,()\s]+)|(A|a|Q|YYYY|YY?|ww?|MM?M?M?|Do|DD?|hh?|HH?|mm?|ss?|S{1,3}|z|ZZ?)/g
const match1 = /\d/
const match2 = /\d\d/
const match3 = /\d{3}/
const match4 = /\d{4}/
const match1to2 = /\d\d?/
const matchSigned = /[+-]?\d+/
const matchOffset = /[+-]\d\d:?(\d\d)?|Z/
const matchWord = /\d*[^-_:/,()\s\d]+/

function parseTwoDigitYear(input: string) {
  const year = +input

  return year + (year > 68 ? 1900 : 2000)
}

function offsetFromString(value: string) {
  if (!value || value === 'Z') {
    return 0
  }

  const parts = value.match(/([+-]|\d\d)/g)!
  const minutes = +parts[1]! * 60 + (+parts[2]! || 0)

  return minutes === 0 ? 0 : parts[0] === '+' ? -minutes : minutes
}

function addInput(property: 'year' | 'month' | 'day' | 'hours' | 'minutes' | 'seconds' | 'week'): Expression[1] {
  return function (input) {
    this[property] = +input
  }
}

const zoneExpression: Expression = [matchOffset, function (input) {
  this.offset = offsetFromString(input)
}]

function monthIndex(input: string, names: readonly string[]) {
  const index = names.indexOf(input) + 1

  if (index < 1) {
    throw new Error('Unknown month name')
  }

  return index % 12 || index
}

const expressions: Record<string, Expression> = {
  A: [matchWord, function (input) {
    this.afternoon = input === 'PM'
  }],
  a: [matchWord, function (input) {
    this.afternoon = input === 'pm'
  }],
  Q: [match1, function (input) {
    this.month = (+input - 1) * 3 + 1
  }],
  S: [match1, function (input) {
    this.milliseconds = +input * 100
  }],
  SS: [match2, function (input) {
    this.milliseconds = +input * 10
  }],
  SSS: [match3, function (input) {
    this.milliseconds = +input
  }],
  s: [match1to2, addInput('seconds')],
  ss: [match1to2, addInput('seconds')],
  m: [match1to2, addInput('minutes')],
  mm: [match1to2, addInput('minutes')],
  H: [match1to2, addInput('hours')],
  h: [match1to2, addInput('hours')],
  HH: [match1to2, addInput('hours')],
  hh: [match1to2, addInput('hours')],
  D: [match1to2, addInput('day')],
  DD: [match2, addInput('day')],
  Do: [matchWord, function (input) {
    this.day = +input.match(/\d+/)![0]
  }],
  w: [match1to2, addInput('week')],
  ww: [match2, addInput('week')],
  M: [match1to2, addInput('month')],
  MM: [match2, addInput('month')],
  MMM: [matchWord, function (input) {
    this.month = monthIndex(input, EN_MONTHS.map(name => name.slice(0, 3)))
  }],
  MMMM: [matchWord, function (input) {
    this.month = monthIndex(input, EN_MONTHS)
  }],
  Y: [matchSigned, addInput('year')],
  YY: [match2, function (input) {
    this.year = parseTwoDigitYear(input)
  }],
  YYYY: [match4, addInput('year')],
  Z: zoneExpression,
  ZZ: zoneExpression,
}

const parserCache = new Map<string, (input: string) => ParsedTime>()

function makeParser(format: string) {
  const cached = parserCache.get(format)

  if (cached) {
    return cached
  }

  const tokens = (format.match(formattingTokens) ?? []).map(token => {
    return expressions[token] ?? token.replace(/^\[|\]$/g, '')
  })

  const parser = (value: string) => {
    const time: ParsedTime = {}
    let input = value
    let start = 0

    for (const token of tokens) {
      if (typeof token === 'string') {
        start += token.length
      } else {
        const [regex, parse] = token
        // A missing part throws here, as in dayjs, and the caller turns it into NaN
        const match = regex.exec(input.slice(start))![0]

        parse.call(time, match)
        input = input.replace(match, '')
      }
    }

    if (time.afternoon !== undefined) {
      if (time.afternoon && time.hours! < 12) {
        time.hours! += 12
      } else if (!time.afternoon && time.hours === 12) {
        time.hours = 0
      }

      delete time.afternoon
    }

    return time
  }

  parserCache.set(format, parser)

  return parser
}
