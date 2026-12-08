import { isPlainObject } from './object-path'

/**
 * Decides one value of a merge: return the value to assign, or `undefined` to merge as usual (lodash's `mergeWith`
 * customizer).
 */
export type IMergeCustomizer = (targetValue: unknown, sourceValue: unknown, key: string, target: object, source: object) => unknown

type IMergeable = Record<string, unknown>

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function isArrayLike(value: unknown): value is ArrayLike<unknown> {
  return Array.isArray(value) || ArrayBuffer.isView(value)
}

function mergeInto(target: IMergeable, source: IMergeable, customizer: IMergeCustomizer | undefined, seen: WeakMap<object, unknown>) {
  for (const key of Object.keys(source)) {
    if (UNSAFE_KEYS.has(key)) {
      continue
    }

    const sourceValue = source[key]
    const targetValue = target[key]
    let value = customizer?.(targetValue, sourceValue, key, target, source)

    if (value === undefined) {
      if (sourceValue !== null && typeof sourceValue === 'object' && seen.has(sourceValue)) {
        // A cycle: reuse the value this source was already merged into
        value = seen.get(sourceValue)
      } else if (isArrayLike(sourceValue)) {
        // Arrays merge index by index into the target's array (a copy of an array-like target, else a new one)
        value = Array.isArray(targetValue) ? targetValue : isArrayLike(targetValue) ? Array.from(targetValue) : []
        seen.set(sourceValue, value)
        mergeInto(value as IMergeable, sourceValue as unknown as IMergeable, customizer, seen)
      } else if (isPlainObject(sourceValue)) {
        // Plain objects merge into the target's object (a new one when the target has none)
        value = targetValue !== null && typeof targetValue === 'object' ? targetValue : {}
        seen.set(sourceValue, value)
        mergeInto(value as IMergeable, sourceValue as IMergeable, customizer, seen)
      } else {
        // Anything else (primitives, Dates, class instances, Maps) is assigned as it is
        value = sourceValue
      }
    }

    // An `undefined` source value never overwrites a value, but adds a missing key
    if (value !== undefined ? !Object.is(targetValue, value) : !(key in target)) {
      target[key] = value
    }
  }
}

/**
 * Deep-merges `sources` into `target` (mutating it) and returns it, a native replacement for lodash's `merge`: plain
 * objects and arrays merge recursively (arrays by index), other values are assigned, an `undefined` source value
 * keeps the target's value.
 */
export function merge<T, S extends unknown[]>(target: T, ...sources: S): T & S[number] {
  return mergeDeepWith(target, sources, undefined) as T & S[number]
}

/** `merge` with a customizer that can decide a value (lodash's `mergeWith`). */
export function mergeDeepWith<T>(target: T, sources: readonly unknown[], customizer: IMergeCustomizer | undefined): T {
  const result = (target ?? {}) as unknown as IMergeable
  const seen = new WeakMap<object, unknown>()

  for (const source of sources) {
    if (source !== null && typeof source === 'object') {
      mergeInto(result, source as IMergeable, customizer, seen)
    }
  }

  return result as T
}
