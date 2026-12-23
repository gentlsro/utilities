import type defu from 'defu'
import { isNil, isPlainObject } from '../utils/object-path'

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

// `defu`, except that an array replaces its fallback instead of joining it. Not built with `createDefu`: in an app
// that does not list `defu` itself, Nuxt points TypeScript at typings without that export
function mergeConfig(source: Config, fallback: unknown) {
  const result: Config = isPlainObject(fallback) ? { ...fallback } : {}

  for (const [key, value] of Object.entries(source)) {
    if (key === '__proto__' || key === 'constructor' || isNil(value)) {
      continue
    }

    result[key] = isPlainObject(value) && isPlainObject(result[key]) ? mergeConfig(value, result[key]) : value
  }

  return result
}

function merge(...layers: unknown[]) {
  return layers.reduce<Config>(mergeConfig, {})
}

type MergeLayers = <T extends Config, Layers extends Config[]>(source: T, ...layers: Layers) => Merged<T, Layers>

// Retain Defu's overload for optional and non-record layers.
export const customDefu = merge as MergeLayers & (typeof defu)['fn']
