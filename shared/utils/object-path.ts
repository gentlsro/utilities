// Native replacements for the lodash object helpers the layers use: `isNil`, `isPlainObject`, `toPath`, `get`, `set`,
// `has`, `pick`, `omit` and `isEmpty`, with lodash's semantics where callers rely on them (dotted and bracket paths, a key
// that itself contains a dot, the default value, `set` creating arrays for index keys).

export type IObjectPath = string | number | symbol | ReadonlyArray<string | number | symbol>

/** Whether the value is `null` or `undefined`. */
export function isNil(value: unknown): value is null | undefined {
  return value === null || value === undefined
}

/** Whether the value is a plain object: made by `{}`, `Object.create(null)` or `new Object()`. */
export function isPlainObject(value: unknown): value is Record<PropertyKey, unknown> {
  if (value === null || typeof value !== 'object' || Object.prototype.toString.call(value) !== '[object Object]') {
    return false
  }

  const proto = Object.getPrototypeOf(value)

  return proto === null || proto === Object.prototype
}

// `a.b[0]["c d"]`: a dotted name, or a bracketed index or quoted key
const PATH_PART = /[^.[\]]+|\[(?:(-?\d+(?:\.\d+)?)|(["'])((?:(?!\2)[^\\]|\\.)*?)\2)\]|(?=(?:\.|\[\])(?:\.|\[\]|$))/g

/** A path as its keys: `'a.b[0]["c"]'` is `['a', 'b', '0', 'c']`; an array path is kept as it is. */
export function toPath(path: IObjectPath): PropertyKey[] {
  if (Array.isArray(path)) {
    return [...path]
  }

  if (typeof path !== 'string') {
    return [path as number | symbol]
  }

  const keys: string[] = []

  if (path.startsWith('.')) {
    keys.push('')
  }

  path.replace(PATH_PART, (match, index?: string, quote?: string, key?: string) => {
    keys.push(quote ? key!.replace(/\\(\\)?/g, '$1') : (index ?? match))

    return ''
  })

  return keys
}

/** The keys a path names in `object`: a string path that is itself a key of the object (`'a.b'`) stays one key. */
function resolvePath(object: unknown, path: IObjectPath): PropertyKey[] {
  if (typeof path === 'string' && !isNil(object) && path in new Object(object)) {
    return [path]
  }

  if (typeof path === 'string' && !/[.[\]]/.test(path)) {
    return [path]
  }

  return toPath(path)
}

/** The value at `path` of `object`, or `defaultValue` when it resolves to `undefined`. */
export function get<TDefault = undefined>(object: unknown, path: IObjectPath, defaultValue?: TDefault): any {
  const keys = resolvePath(object, path)
  let value: unknown = object

  for (const key of keys) {
    if (isNil(value)) {
      value = undefined
      break
    }

    value = (value as Record<PropertyKey, unknown>)[key]
  }

  return value === undefined ? defaultValue : value
}

const INDEX_KEY = /^(?:0|[1-9]\d*)$/

/**
 * Writes `value` at `path` of `object` (mutating it) and returns `object`. Missing or primitive steps become an array
 * when the next key is an index, otherwise a plain object, as lodash's `set` does.
 */
export function set<T>(object: T, path: IObjectPath, value: unknown): T {
  if (object === null || (typeof object !== 'object' && typeof object !== 'function')) {
    return object
  }

  const keys = resolvePath(object, path)
  let current = object as Record<PropertyKey, unknown>

  keys.forEach((key, index) => {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return
    }

    if (index === keys.length - 1) {
      current[key] = value

      return
    }

    const next = current[key]

    if (next === null || (typeof next !== 'object' && typeof next !== 'function')) {
      current[key] = typeof keys[index + 1] === 'number' || INDEX_KEY.test(String(keys[index + 1])) ? [] : {}
    }

    current = current[key] as Record<PropertyKey, unknown>
  })

  return object
}

/** Whether `path` is a direct (own) property path of `object`, as lodash's `has`. */
export function has(object: unknown, path: IObjectPath): boolean {
  let value = object

  for (const key of resolvePath(object, path)) {
    if (isNil(value) || !Object.hasOwn(value, key)) {
      return false
    }

    value = (value as Record<PropertyKey, unknown>)[key]
  }

  return true
}

/** Whether `path` exists in `object` (own or inherited), as lodash's `hasIn`. */
function hasPath(object: unknown, keys: PropertyKey[]) {
  let value = object

  for (const key of keys) {
    if (isNil(value) || !(key in new Object(value))) {
      return false
    }

    value = (value as Record<PropertyKey, unknown>)[key]
  }

  return true
}

/** A new object with only the given paths of `object` (deep paths make nested objects). */
export function pick<T extends object, K extends keyof T>(object: T | null | undefined, ...paths: Array<K | readonly K[]>): Pick<T, K>
export function pick(object: unknown, ...paths: Array<IObjectPath | readonly IObjectPath[]>): Record<string, any>
export function pick(object: unknown, ...paths: Array<IObjectPath | readonly IObjectPath[]>) {
  const result: Record<PropertyKey, unknown> = {}

  if (isNil(object)) {
    return result
  }

  for (const path of paths.flat() as IObjectPath[]) {
    const keys = resolvePath(object, path)

    if (hasPath(object, keys)) {
      set(result, keys, get(object, keys))
    }
  }

  return result
}

/**
 * A copy of `object` without the given paths. The objects along a deep path are copied, the rest is shared (lodash
 * deep-clones everything; no caller mutates the result's nested values).
 */
export function omit<T extends object, K extends keyof T>(object: T | null | undefined, ...paths: Array<K | readonly K[]>): Omit<T, K>
export function omit(object: unknown, ...paths: Array<IObjectPath | readonly IObjectPath[]>): Record<string, any>
export function omit(object: unknown, ...paths: Array<IObjectPath | readonly IObjectPath[]>) {
  if (isNil(object)) {
    return {}
  }

  const result: Record<PropertyKey, unknown> = { ...(object as object) }

  for (const path of paths.flat() as IObjectPath[]) {
    const keys = resolvePath(object, path)
    let current = result

    for (const [index, key] of keys.entries()) {
      if (index === keys.length - 1) {
        delete current[key]
        break
      }

      const next = current[key]

      if (next === null || typeof next !== 'object') {
        break
      }

      current[key] = Array.isArray(next) ? [...next] : { ...next }
      current = current[key] as Record<PropertyKey, unknown>
    }
  }

  return result
}

/**
 * Whether the value is empty: `null` or `undefined`, a string or array of length 0, a Map or Set of size 0, an object
 * with no own enumerable keys. Numbers and booleans count as empty, as in lodash.
 */
export function isEmpty(value: unknown): boolean {
  if (isNil(value)) {
    return true
  }

  if (typeof value === 'string' || Array.isArray(value) || ArrayBuffer.isView(value)) {
    return (value as { length: number }).length === 0
  }

  if (value instanceof Map || value instanceof Set) {
    return value.size === 0
  }

  if (typeof value === 'object') {
    return Object.keys(value).length === 0
  }

  return true
}
