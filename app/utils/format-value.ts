import utilsConfig from '$utilsConfig'

// Types
import type { IFormatValueOptions } from '../types/format-value-options.type'

// Functions
import { predictDataType } from '../functions/predict-data-type'
import { useDateUtils } from '../composables/useDateUtils'
import { useNumber } from '../composables/useNumber'
import { useDuration } from '../composables/useDuration'
import { parseBool } from './boolean-value'
import { formatDatePattern, toZonedDateTime } from '../../shared/utils/date'
import { isSerializedInstant } from '../../shared/utils/is-wall-clock-date'

function handleDefaultFormat(payload: {
  value: any
  options: IFormatValueOptions
  dateFormat?: string
  emptyValue?: any
  predictDataType?: IFormatValueOptions['predictDataType']
  formatNumber: ReturnType<typeof useNumber>['formatNumber']
  getDuration: ReturnType<typeof useDuration>['getDuration']
  formatDate: ReturnType<typeof useDateUtils>['formatDate']
  formatTime: ReturnType<typeof useDateUtils>['formatTime']
  useUtc?: boolean
  timeZone?: string
}) {
  const {
    value,
    options,
    dateFormat,
    emptyValue,
    predictDataType: _predictDataType,
    formatNumber,
    getDuration,
    formatDate,
    formatTime,
    useUtc,
    timeZone,
  } = payload

  if (_predictDataType) {
    options.dataType = predictDataType(_predictDataType)
  }

  switch (options.dataType) {
    case 'number':
    case 'numberSimple':
      return formatNumber(value)

    case 'currency':
    case 'currencySimple':
      return formatNumber(value, {
        intlOptions: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
      })

    case 'decimal':
    case 'decimalSimple':
      return value

    case 'duration':
    case 'durationSimple':
      return getDuration(value).formattedWithUnit

    case 'date':
    case 'dateSimple':
      if (dateFormat) {
        const date = toZonedDateTime(value, { utc: useUtc })

        if (!date) {
          return ''
        }

        const isShownInZone = timeZone && !useUtc && isSerializedInstant(value)

        return formatDatePattern(isShownInZone ? date.withTimeZone(timeZone) : date, dateFormat)
      } else {
        return formatDate(value, 'short', timeZone)
      }

    case 'datetime':
    case 'datetimeSimple':
      return formatDate(value, 'long', timeZone)

    case 'fullDateTime':
    case 'fullDateTimeSimple':
      return formatDate(value, 'shortLongWithSeconds', timeZone)

    case 'timestamp':
    case 'timestampSimple':
      return formatDate(value, 'timestamp')

    case 'yearMonth':
    case 'yearMonthSimple':
      return formatDate(value, 'yearMonth', timeZone)

    case 'time':
    case 'timeSimple':
      return formatTime(value)

    case 'boolean':
    case 'bool':
    case 'booleanSimple':
    case 'boolSimple': {
      // The Table's check and toggle and the boolean editor read the value
      // with the same rule, so "Yes" never sits beside an empty box.
      const bool = parseBool(value)

      if (bool === null) {
        return emptyValue
      }

      return bool ? $t('general.yes') : $t('general.no')
    }

    case 'string':
    case 'stringSimple':
    default:
      return value
  }
}

export function formatValue(
  value: any,
  row?: any,
  options: IFormatValueOptions = {},
): any {
  const rC = useRuntimeConfig()
  options.formatFncByDataType ??= utilsConfig.dataTypeExtend.formatFncByDataType
  options.useUtc ??= rC.public.useUtc

  const {
    dateFormat,
    localeIso = 'en-US',
    emptyValue,
    predictDataType: _predictDataType,
    format,
    formatFncByDataType = {},
    useUtc,
    timeZone,
  } = options

  const { formatDate, formatTime } = useDateUtils({ localeIso })
  const { formatNumber } = useNumber({ localeIso })
  const { getDuration } = useDuration({ localeIso })

  if (Array.isArray(value)) {
    return value
      .map(val => formatValue(val, row, options))
      .join(', ') as string
  }

  if (isEqual(value, emptyValue)) {
    return emptyValue
  }
  if (isNil(value)) {
    return ''
  }

  if (format) {
    return format(row ?? {}, value, options)
  }

  const defaultFormatPayload = {
    value,
    options,
    dateFormat,
    emptyValue,
    predictDataType: _predictDataType,
    formatNumber,
    getDuration,
    formatDate,
    formatTime,
    useUtc,
    timeZone,
  }

  const _dataType = options.dataType as keyof typeof formatFncByDataType
  const customFormatFnc = _dataType && formatFncByDataType[_dataType]

  if (customFormatFnc) {
    return customFormatFnc(value, row, {
      ...options,
      formatFnc: formatValue,
      defaultHandler: () => handleDefaultFormat(defaultFormatPayload),
    })
  }

  return handleDefaultFormat(defaultFormatPayload)
}
