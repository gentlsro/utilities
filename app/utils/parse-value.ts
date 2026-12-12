import type { ExtendedDataType } from '$dataType'
import utilsConfig from '$utilsConfig'

// Functions
import { formatDatePattern, toZonedDateTime } from '../../shared/utils/date'
import { predictDataType } from '../functions/predict-data-type'
import { isBooleanDataType, parseBool } from './boolean-value'

function handleParseValue(payload: {
  value: any
  dataType?: ExtendedDataType
  options?: {
    dateFormat?: string
    timezone?: string
    predictDataType?: PredictDataTypeOptions
    useUtc?: boolean
  }
}) {
  let { value, dataType, options } = payload
  const { dateFormat, predictDataType: _predictDataType, timezone, useUtc } = options || {}

  if (!dataType && _predictDataType) {
    const predictedDataType = predictDataType(_predictDataType)

    dataType = predictedDataType
  }

  // The same rule as `filterData` and the Table's check, for `boolean`, `bool`
  // and their `Simple` variants. A value that is neither stays `undefined`
  if (isBooleanDataType(dataType)) {
    return value === 'null' ? null : parseBool(value) ?? undefined
  }

  dataType = dataType?.replace(/Simple$/, '') as ExtendedDataType

  switch (dataType) {
    case 'number':
    case 'currency':
    case 'percent':
      return Number(value)

    case 'date':
    case 'datetime':
    case 'timestamp':
    case 'yearMonth': {
      const parsed = toZonedDateTime(value, { utc: dataType === 'timestamp' || useUtc })

      if (!parsed) {
        return undefined
      }

      return dateFormat
        ? formatDatePattern(timezone ? parsed.withTimeZone(timezone) : parsed, dateFormat)
        : parsed
    }

    case 'string':
    case 'time':
    default:
      return value
  }
}

export function parseValue(
  value: any,
  dataType?: ExtendedDataType,
  options?: {
    dateFormat?: string
    timezone?: string
    predictDataType?: PredictDataTypeOptions
    useUtc?: boolean
    additionalData?: any
    parseFncByDataType?: Partial<Record<ExtendedDataType, (payload: {
      value: any
      dataType?: ExtendedDataType
      options?: any
      defaultHandler?: () => any
    }) => any>>
  },
) {
  const rC = useRuntimeConfig()

  options ??= {}
  options.parseFncByDataType ??= utilsConfig.dataTypeExtend.parseFncByDataType
  options.useUtc ??= rC.public.useUtc

  if (isNil(value)) {
    return value
  }

  const parseFncByDataType = options.parseFncByDataType ?? {}
  const _dataType = dataType as keyof typeof parseFncByDataType
  const customParseFnc = dataType && parseFncByDataType[_dataType]

  if (customParseFnc) {
    return customParseFnc({
      value,
      dataType,
      options,
      defaultHandler: () => handleParseValue({ value, dataType, options }),
    })
  }

  return handleParseValue({ value, dataType, options })
}
