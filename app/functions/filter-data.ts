import { get, isEmpty, isNil } from '../../shared/utils/object-path'
import { ComparatorEnum } from '$comparatorEnum'
import type { ExtendedDataType } from '$dataType'

// Types
import type { IItem } from '../../shared/types/item.type'
import type { ObjectKey } from '../../shared/types/object-key.type'

// Functions
import { isSameDay, localTimeZone, toZonedDateTime } from '../../shared/utils/date'
import { isSerializedInstant } from '../../shared/utils/is-wall-clock-date'
import { isBooleanDataType, parseBool } from '../utils/boolean-value'
import { transliterateText } from '../utils/transliterate'

export function getFilterRowValue<T extends IItem>(
  row: T,
  filter: Pick<IFilterDataItem<T>, 'field' | 'format' | 'filterFormat'>,
) {
  if (filter.filterFormat) {
    return filter.filterFormat(row)
  }

  const raw = get(row, filter.field)

  return filter.format ? filter.format(row, raw) : raw
}

export type IFilterDataItem<T extends IItem = IItem> = {
  field: ObjectKey<T>
  filterField?: ObjectKey<T>
  value?: any
  comparator: ComparatorEnum
  dataType?: ExtendedDataType
  filteredKeys?: Record<string | number, boolean>
  filterFormat?: (row: T) => string | number | boolean
  format?: (row: T, value?: any) => string | number | boolean
}

/** How filter values are read; shared by `filterData` and `handleFilterData` */
type IFilterReadOptions = {
  useUtc?: boolean
  /**
   * IANA zone serialized instants (timestamps, strings with a zone) are read
   * in when `useUtc` is `false`; `undefined` is the zone the code runs in.
   * A component hydrating server HTML passes the server's zone, so it keeps
   * the rows the server kept (see `useDisplayTimeZone`).
   */
  timeZone?: string
  /** Date types, app-extended ones included; the built-in ones always count */
  dateTypes?: ExtendedDataType[]
  /** Number types, app-extended ones included; the built-in ones always count */
  numberTypes?: ExtendedDataType[]
}

type IFilterDataOptions<T extends IItem> = IFilterReadOptions & {
  data: T[]
  filters: IFilterDataItem<T>[]
  rowKey?: string
  transliterate?: boolean
  normalizeText: (text: string) => string
  runAll?: boolean
  onInvalid?: (filter: IFilterDataItem<T>, row: T) => void
}

type IFilterValueKind = 'boolean' | 'number' | 'date'

/** A filter with its value kind resolved once, before it is applied to the rows */
type IPreparedFilter = Pick<IFilterReadOptions, 'useUtc' | 'timeZone'> & {
  comparator: ComparatorEnum
  dataType?: ExtendedDataType
  kind?: IFilterValueKind
  textFnc: (text: string) => string
  /** The patterns of `like` read so far, by their text: the same few are tested against every row */
  likePatterns: Map<string, RegExp>
}

// Built-in date types. `useFiltering` adds the app-extended list
// (`getDateTypes`); reading the Utilities config here would bundle it into
// the Pivot worker, which cannot evaluate it.
const DEFAULT_DATE_TYPES = (['date', 'datetime', 'yearMonth', 'timestamp', 'fullDateTime'] as const)
  .flatMap(type => [type, `${type}Simple`] as ExtendedDataType[])

// Built-in numeric types, which compare by value. `useFiltering` adds the
// app's configured number types (`getNumberDataTypes`)
const DEFAULT_NUMBER_TYPES = (['number', 'percent', 'currency', 'duration', 'decimal'] as const)
  .flatMap(type => [type, `${type}Simple`] as ExtendedDataType[])

// Comparators that test the text of a value. They read a number as it is
// written: a decimal `1.50` must still contain `50`
const TEXT_COMPARATORS = new Set<ComparatorEnum>([
  ComparatorEnum.STARTS_WITH,
  ComparatorEnum.NOT_STARTS_WITH,
  ComparatorEnum.ENDS_WITH,
  ComparatorEnum.NOT_ENDS_WITH,
  ComparatorEnum.CONTAINS,
  ComparatorEnum.NOT_CONTAINS,
  ComparatorEnum.LIKE,
  ComparatorEnum.NOT_LIKE,
])

function getFilterValueKind(
  dataType: ExtendedDataType | undefined,
  options: IFilterReadOptions,
): IFilterValueKind | undefined {
  if (!dataType) {
    return
  }

  if (isBooleanDataType(dataType)) {
    return 'boolean'
  }

  const isOfType = (types: ExtendedDataType[] = []) => types.includes(dataType)
    || types.includes(dataType.replace(/Simple$/, '') as ExtendedDataType)

  if (isOfType(DEFAULT_NUMBER_TYPES) || isOfType(options.numberTypes)) {
    return 'number'
  }

  if (isOfType(DEFAULT_DATE_TYPES) || isOfType(options.dateTypes)) {
    return 'date'
  }
}

/**
 * The number a value stands for, or `undefined` when it stands for none: `''`
 * and `' '` are no number (`Number('')` would be `0`), nor are `'abc'` and `NaN`
 */
function parseNumber(value: unknown) {
  if (isNil(value)) {
    return value
  }

  if (typeof value === 'string' && !value.trim()) {
    return
  }

  const num = typeof value === 'number' || typeof value === 'string'
    ? Number(value)
    : Number.NaN

  return Number.isNaN(num) ? undefined : num
}

/**
 * The value as a `Temporal.ZonedDateTime`. A serialized instant is read at its
 * wall-clock time in `timeZone`, as a local date: it then falls on the same day,
 * and compares with other dates the same way, as on a machine that runs in
 * `timeZone`. Wall-clock strings and `Date`/`Temporal` objects keep their zone.
 */
function parseFilterDate(value: any, filter: IPreparedFilter) {
  const { useUtc, timeZone } = filter
  const utc = useUtc ?? true
  const date = toZonedDateTime(value, { utc })

  if (!date) {
    return undefined
  }

  if (!timeZone || utc || !isSerializedInstant(value)) {
    return date
  }

  return date.withTimeZone(timeZone).toPlainDateTime().toZonedDateTime(localTimeZone())
}

function parseFilterValue(value: any, filter: IPreparedFilter) {
  if (isNil(value)) {
    return value
  }

  switch (filter.kind) {
    // The same rule as the Table's check and "Yes"/"No", so a row showing "Yes"
    // passes "is true". A value that is neither stays `undefined` (not `null`),
    // so "is null" does not match it
    case 'boolean':
      return value === 'null' ? null : parseBool(value) ?? undefined

    case 'number':
      return parseNumber(value)

    case 'date':
      return parseFilterDate(value, filter)

    default:
      return value
  }
}

/**
 * Whether two parsed values are equal. A value that does not parse equals
 * nothing, not even another such value: an unknown boolean or number is
 * `undefined`, an invalid date is never the same day as anything. Dates are
 * equal on the same day
 */
function isEqualParsed(rowValue: any, value: any, kind?: IFilterValueKind) {
  if (kind && (rowValue === undefined || value === undefined)) {
    return false
  }

  if (kind === 'date' && !isNil(rowValue) && !isNil(value)) {
    return isSameDay(rowValue, value)
  }

  return rowValue === value
}

/**
 * Whether the row value equals the value. Numbers, booleans and dates compare
 * by their parsed value (`1.5` is not `15`), other values after the same text
 * normalization as the other comparators. An array row value matches when one
 * of its items does
 */
function isRowValueIn(filter: IPreparedFilter, rowValue: any, value: any) {
  const rowValues = Array.isArray(rowValue) ? rowValue : [rowValue]

  // The text normalization drops `.` and `-`, so 1.5 would equal 15 there
  if (filter.kind) {
    const parsedValue = parseFilterValue(value, filter)

    return rowValues.some(val => isEqualParsed(parseFilterValue(val, filter), parsedValue, filter.kind))
  }

  const normalize = (val: any) => normalizeFilterText(filter, val)
  const normalizedValue = normalize(value)

  return rowValues.some(val => normalize(val) === normalizedValue)
}

/**
 * Whether the row holds the same list as the value, in any order. Numbers,
 * booleans and dates compare item by item by their parsed value: a list does
 * not parse as one number or date
 */
function isSameList(filter: IPreparedFilter, rowValue: any, value: any) {
  if (!Array.isArray(rowValue) || !Array.isArray(value) || rowValue.length !== value.length) {
    return false
  }

  const parse = (val: any) => filter.kind ? parseFilterValue(val, filter) : val
  const isSame = (a: any, b: any) => filter.kind ? isEqualParsed(a, b, filter.kind) : a === b
  const rowItems = rowValue.map(parse)
  const items = value.map(parse)

  return items.every(item => rowItems.some(rowItem => isSame(rowItem, item)))
    && rowItems.every(rowItem => items.some(item => isSame(rowItem, item)))
}

/**
 * The text a value is compared by. The normalization drops punctuation, so text that is nothing else (`+`, `%`) stays
 * as it is: as an empty text, it would match every row
 */
function normalizeFilterText(filter: IPreparedFilter, value: any) {
  const text: string = (value ?? '').toString()

  const normalized = filter.textFnc(text)

  return normalized.trim() ? normalized : text.toLowerCase()
}

/** Text with its case and diacritics normalized character by character, so punctuation stays */
function normalizeKeepingPunctuation(filter: IPreparedFilter, text: string) {
  return Array.from(text.normalize('NFC'), char => filter.textFnc(char) || char.toLowerCase()).join('')
}

/**
 * Whether the text matches an SQL `LIKE` pattern as a whole: `%` is any run of characters, `_` one character and a
 * backslash makes the next character literal
 */
function isLike(filter: IPreparedFilter, rowValue: any, value: any) {
  if (isNil(rowValue)) {
    return false
  }

  const text: string = (value ?? '').toString()
  let pattern = filter.likePatterns.get(text)

  if (!pattern) {
    const source = text.replace(/\\([\s\S])|([%_])|([^\\%_]+|\\)/g, (_, escaped, wildcard, literal) => {
      if (wildcard) {
        return wildcard === '%' ? '[\\s\\S]*' : '[\\s\\S]'
      }

      return normalizeKeepingPunctuation(filter, escaped ?? literal).replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')
    })

    pattern = new RegExp(`^${source}$`, 'u')
    filter.likePatterns.set(text, pattern)
  }

  return pattern.test(normalizeKeepingPunctuation(filter, rowValue.toString()))
}

function compareText(filter: IPreparedFilter, rowValue: any, value: any) {
  if (filter.comparator === ComparatorEnum.LIKE) {
    return isLike(filter, rowValue, value)
  }

  if (filter.comparator === ComparatorEnum.NOT_LIKE) {
    return !isLike(filter, rowValue, value)
  }

  const text = normalizeFilterText(filter, value)
  // A filter of punctuation only is looked for in the row's text as it is written
  const rowText = filter.textFnc(text).trim()
    ? normalizeFilterText(filter, rowValue)
    : (rowValue ?? '').toString().toLowerCase()

  switch (filter.comparator) {
    case ComparatorEnum.STARTS_WITH:
      return rowText.startsWith(text)

    case ComparatorEnum.NOT_STARTS_WITH:
      return !rowText.startsWith(text)

    case ComparatorEnum.ENDS_WITH:
      return rowText.endsWith(text)

    case ComparatorEnum.NOT_ENDS_WITH:
      return !rowText.endsWith(text)

    case ComparatorEnum.CONTAINS:
      return rowText.includes(text)

    default:
      return !rowText.includes(text)
  }
}

function compareFilterValue(filter: IPreparedFilter, rowValue: any, value: any) {
  const { comparator, dataType, kind } = filter

  // List comparators compare whole values (not substrings) and handle array
  // row values, which the string normalization below would join together
  if (comparator === ComparatorEnum.IN || comparator === ComparatorEnum.NOT_IN
    || comparator === ComparatorEnum.IN_NONE) {
    const isIn = isRowValueIn(filter, rowValue, value)

    return comparator === ComparatorEnum.IN ? isIn : !isIn
  }

  if (comparator === ComparatorEnum.IN_EVERY) {
    return isSameList(filter, rowValue, value)
  }

  if ((!kind || kind === 'number') && TEXT_COMPARATORS.has(comparator)) {
    return compareText(filter, rowValue, value)
  }

  let formattedRowValue = parseFilterValue(rowValue, filter)
  let formattedValue = parseFilterValue(value, filter)

  if (dataType === 'string' || dataType === 'stringSimple') {
    formattedRowValue = normalizeFilterText(filter, formattedRowValue) || undefined
    formattedValue = normalizeFilterText(filter, formattedValue) || undefined
  }

  if (TEXT_COMPARATORS.has(comparator)) {
    return compareText(filter, formattedRowValue, formattedValue)
  }

  const isEqual = isEqualParsed(formattedRowValue, formattedValue, kind)

  // Only a missing number is empty: `''` and `'abc'` parse to no number, but
  // they are values a row holds
  const emptyRowValue = kind === 'number' ? rowValue : formattedRowValue

  const compareOrder = (a: any, b: any) => {
    if ((kind === 'number' || kind === 'date') && (isNil(a) || isNil(b))) {
      return undefined
    }

    if (kind === 'date') {
      if (dataType === 'date' || dataType === 'dateSimple') {
        return Temporal.PlainDate.compare(a.toPlainDate(), b.toPlainDate())
      }

      return Temporal.Instant.compare(a.toInstant(), b.toInstant())
    }

    if (a > b) {
      return 1
    }
    if (a < b) {
      return -1
    }
    if (a === b) {
      return 0
    }

    return undefined
  }

  switch (comparator) {
    case ComparatorEnum.GREATER_THAN: {
      const cmp = compareOrder(formattedRowValue, formattedValue)

      return cmp !== undefined && cmp > 0
    }

    case ComparatorEnum.LESS_THAN: {
      const cmp = compareOrder(formattedRowValue, formattedValue)

      return cmp !== undefined && cmp < 0
    }

    case ComparatorEnum.GREATER_THAN_OR_EQUAL: {
      const cmp = compareOrder(formattedRowValue, formattedValue)

      return cmp !== undefined && cmp >= 0
    }

    case ComparatorEnum.LESS_THAN_OR_EQUAL: {
      const cmp = compareOrder(formattedRowValue, formattedValue)

      return cmp !== undefined && cmp <= 0
    }

    case ComparatorEnum.NOT_EQUAL:
    case ComparatorEnum.NOT_IS:
      return !isEqual

    case ComparatorEnum.IS_EMPTY:
      return Array.isArray(emptyRowValue) ? !emptyRowValue.length : isNil(emptyRowValue)

    case ComparatorEnum.NOT_IS_EMPTY:
      return Array.isArray(emptyRowValue) ? !!emptyRowValue.length : !isNil(emptyRowValue)

    // `EQUAL`, `IS` and any other comparator
    default:
      return isEqual
  }
}

/** Whether the row value passes the filter, item by item for a list value */
function matchFilter(payload: {
  filter: IPreparedFilter
  rowValue: any
  value: any
  onInvalid?: () => void
}) {
  const { filter, rowValue, value, onInvalid } = payload

  if (!Array.isArray(value)) {
    const isValid = compareFilterValue(filter, rowValue, value)

    if (!isValid) {
      onInvalid?.()
    }

    return isValid
  }

  // `in.every` compares the whole list. `not.in` and `in.none` must hold for
  // every item, the other comparators for one
  const isWholeList = filter.comparator === ComparatorEnum.IN_EVERY
  const isEveryItem = filter.comparator === ComparatorEnum.NOT_IN
    || filter.comparator === ComparatorEnum.IN_NONE
  const comparatorValues = isWholeList ? [value] : value
  let isValid = isEveryItem

  comparatorValues.forEach(comparatorValue => {
    const isItemValid = compareFilterValue(filter, rowValue, comparatorValue)

    if (!isItemValid) {
      onInvalid?.()
    }

    isValid = isEveryItem ? isValid && isItemValid : isValid || isItemValid
  })

  return isValid
}

function prepareFilter(payload: IFilterReadOptions & {
  comparator: ComparatorEnum
  dataType?: ExtendedDataType
  textFnc: (text: string) => string
}): IPreparedFilter {
  const { comparator, dataType, textFnc, useUtc, timeZone } = payload

  return {
    comparator,
    dataType,
    kind: getFilterValueKind(dataType, payload),
    textFnc,
    // The timestamp formatter always displays UTC, even when datetime is local.
    useUtc: dataType === 'timestamp' || dataType === 'timestampSimple' ? true : useUtc,
    timeZone,
    likePatterns: new Map(),
  }
}

/**
 * Whether one row value passes a filter, by the rule `filterData` applies to
 * each row; for callers that test a single value (`useFiltering().handleFilter`).
 * A list value is compared item by item, as in `filterData`.
 */
export function handleFilterData(payload: IFilterReadOptions & {
  comparator: ComparatorEnum
  rowValue: any
  value: any
  dataType?: ExtendedDataType
  textFnc: (text: string) => string
}) {
  return matchFilter({
    filter: prepareFilter(payload),
    rowValue: payload.rowValue,
    value: payload.value,
  })
}

export function filterData<T extends IItem = IItem>(options: IFilterDataOptions<T>) {
  const {
    data,
    filters,
    rowKey = 'id',
    transliterate: useTransliterate = false,
    normalizeText,
    runAll = false,
    onInvalid,
  } = options

  const textFnc = useTransliterate ? transliterateText : normalizeText
  const preparedFilters = filters.map(filter => ({
    filter,
    prepared: prepareFilter({ ...options, comparator: filter.comparator, dataType: filter.dataType, textFnc }),
  }))

  return data.filter(row => {
    let valid = true

    preparedFilters.forEach(({ filter, prepared }) => {
      if (!valid && !runAll) {
        return
      }

      if (filter.filteredKeys && !isEmpty(filter.filteredKeys)) {
        valid = !!filter.filteredKeys?.[get(row, rowKey) as any]

        return
      }

      const rowValue = getFilterRowValue(row, filter)

      const isFilterValid = matchFilter({
        filter: prepared,
        rowValue,
        value: filter.value,
        onInvalid: onInvalid && (() => onInvalid(filter, row)),
      })

      valid = valid && isFilterValid
    })

    return valid
  })
}
