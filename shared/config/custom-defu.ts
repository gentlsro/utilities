import { createDefu } from 'defu'

// Defu's built-in return type combines array elements, widening tuples.
// Our merger takes the first non-null value and only recurses into records.
type Config = Record<string, unknown>
type MergeValue<T, Fallback> = T extends null | undefined
  ? Fallback
  : T extends Config
    ? Fallback extends Config ? MergeConfig<T, Fallback> : T
    : T

type MergeConfig<T, Fallback> = Omit<T, keyof Fallback> & Omit<Fallback, keyof T> & {
  [K in keyof T & keyof Fallback]: MergeValue<T[K], Fallback[K]>
}

type Merged<T, Layers> = Layers extends [infer Next, ...infer Rest]
  ? Merged<MergeConfig<T, Next>, Rest>
  : T

const merge = createDefu((obj, key, value) => {
  // For arrays, use the value, don't extend
  if (Array.isArray(obj[key])) {
    obj[key] = value ?? obj[key]

    return true
  }
})

type MergeLayers = <T extends Config, Layers extends Config[]>(source: T, ...layers: Layers) => Merged<T, Layers>

// Retain Defu's overload for optional and non-record layers.
export const customDefu = merge as MergeLayers & typeof merge
