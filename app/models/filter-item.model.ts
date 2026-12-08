import { klona } from 'klona/full'
import type { Required } from 'utility-types'
import type { ExtendedDataType } from '$dataType'
import { ComparatorEnum } from '$comparatorEnum'

// Types
import type { IItem } from '../../shared/types/item.type'
import type { ObjectKey } from '../../shared/types/object-key.type'

// Functions
import { generateUUID } from '../../shared/utils/generate-uuid'

export class FilterItem<T = IItem> {
  id: number | string
  name: string | number | Extract<keyof T, string | number>
  field: ObjectKey<T>
  dataType: ExtendedDataType = 'string'
  format?: (row: T, value?: any) => string | number | boolean
  filterFormat?: (row: T) => string | number | boolean
  comparator = ComparatorEnum.STARTS_WITH

  /**
   * We might need to filter by a different field than the one displayed,
   * this property is used for that
   */
  filterField?: ObjectKey<T>

  // This is for optimalization purposes in table filters -> after filtering,
  // the FilterItem saves the currently filtered keys to reference them later if I need it
  filteredKeys: Record<string | number, boolean>

  /**
   * When filter is `nonInteractive`, it means that it is not directly accessible
   * in the column filters or anywhere else ~ it must be accessed somehow manually
   */
  nonInteractive?: boolean

  /**
   * This is what we are filtering by
   */
  value?: any

  // This is for cases when we want to create custom filter strings
  // Example: .d5 ~ Friday, .D5 ~ 5th day of the month
  keepOriginal?: boolean

  /**
   * Miscellanous data that can be used for anything
   */
  misc: IItem = {}

  /**
   * Function to inject the `filterDbQuery` getter to customize it
   */
  customDbQueryFnc?: (
    filterItem: FilterItem<T>,
    query: Record<string, any>,
  ) => Record<string, any> | undefined

  get filterDbQuery() {
    if (isEmpty(this.value)) {
      return undefined
    }

    const query: Record<string, any> = {}

    if (this.customDbQueryFnc) {
      return this.customDbQueryFnc(this, query)
    }

    set(query, this.field, {
      [this.comparator]: this.value,
    })

    return query
  }

  constructor(obj: Required<Partial<FilterItem<T>>, 'field'>) {
    // Filters created in the same millisecond must not share an id: they are
    // edited and removed by it (e.g. in the query builder's column filters)
    this.id = obj.id ?? generateUUID()
    this.name = obj.name ?? obj.field
    this.field = obj.field
    this.filterField = obj.filterField
    this.format = obj.format
    this.filterFormat = obj.filterFormat
    this.value = klona(obj.value)
    this.comparator = obj.comparator ?? this.comparator
    this.dataType = obj.dataType ?? this.dataType
    this.nonInteractive = obj.nonInteractive
    this.misc = obj.misc ?? this.misc

    this.filteredKeys = obj.filteredKeys ?? {}
    this.keepOriginal = obj.keepOriginal
    this.customDbQueryFnc = obj.customDbQueryFnc
  }
}
