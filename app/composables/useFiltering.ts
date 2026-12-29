import type { ComparatorEnum } from '$comparatorEnum'
import type { ExtendedDataType } from '$dataType'
import utilsConfig from '$utilsConfig'

// Types
import type { IItem } from '../../shared/types/item.type'

// Models
import type { FilterItem } from '../models/filter-item.model'
import { getDateTypes, getNumberDataTypes } from '../utils/data-types'

// Functions
import { useText } from './useText'
import { filterData as filterDataCore, handleFilterData } from '../functions/filter-data'
import { transliterateText } from '../utils/transliterate'

type IFilter<T> = Pick<
  FilterItem<T>,
  | 'field'
  | 'filterField'
  | 'value'
  | 'comparator'
  | 'dataType'
  | 'filteredKeys'
  | 'filterFormat'
  | 'format'
>

export function useFiltering() {
  const rC = useRuntimeConfig()
  const { normalizeText } = useText()

  const filterDataCoreFn = <T extends IItem = IItem>(
    data: T[],
    filters: IFilter<T>[],
    rowKey = 'id',

    options?: {
      runAll?: boolean
      onInvalid?: (filter: any, row: T) => void
      transliterate?: boolean
      useUtc?: boolean
      timeZone?: string
      dateTypes?: ExtendedDataType[]
    },
  ) => {
    const {
      runAll = false,
      onInvalid,
      transliterate = false,
      useUtc,
      timeZone,
      dateTypes = getDateTypes(),
    } = options ?? {}

    return filterDataCore({
      data,
      filters,
      rowKey,
      normalizeText,
      transliterate,
      runAll,
      onInvalid,
      useUtc,
      timeZone,
      dateTypes,
      numberTypes: getNumberDataTypes(),
    })
  }

  // The core comparison `filterData` applies to each row, so one value and a
  // filtered list follow the same rules
  const handleFilter = (
    comparator: ComparatorEnum,
    rowValue: any,
    value: any,
    dataType?: ExtendedDataType,
    options: {
      transliterate?: boolean
      useUtc?: boolean
      timeZone?: string
      dateTypes?: ExtendedDataType[]
    } = {},
  ) => {
    return handleFilterData({
      comparator,
      rowValue,
      value,
      dataType,
      textFnc: options.transliterate ? transliterateText : normalizeText,
      useUtc: options.useUtc,
      timeZone: options.timeZone,
      dateTypes: options.dateTypes ?? getDateTypes(),
      numberTypes: getNumberDataTypes(),
    })
  }

  function filterData<T extends IItem = IItem>(
    dataRef: MaybeRefOrGetter<T[]>,
    filtersRef: MaybeRefOrGetter<IFilter<T>[]>,
    rowKey = 'id',

    options?: {
      runAll?: boolean
      onInvalid?: (filter: any, row: T) => void
      /** Zone serialized instants are read in for date filters, see `useDisplayTimeZone` */
      timeZone?: string
    },
  ) {
    const data = toValue(dataRef)
    const filters = toValue(filtersRef)

    const dateTypes = getDateTypes(
      utilsConfig.dataTypeExtend.dateTimeDataTypes,
    )

    return filterDataCoreFn(data, filters, rowKey, {
      ...options,
      transliterate: rC.public.transliterate,
      useUtc: rC.public.useUtc,
      dateTypes,
    })
  }

  function handleFilterWithConfig(...args: Parameters<typeof handleFilter>) {
    const [comparator, rowValue, value, dataType, options] = args

    const dateTypes = getDateTypes(
      utilsConfig.dataTypeExtend.dateTimeDataTypes,
    )

    return handleFilter(comparator, rowValue, value, dataType, {
      ...options,
      transliterate: rC.public.transliterate,
      useUtc: rC.public.useUtc,
      dateTypes,
    })
  }

  return {
    filterData,
    handleFilter: handleFilterWithConfig,
  }
}
