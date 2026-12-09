/**
 * Deep equality, a native replacement for lodash's `isEqual`: primitives by SameValueZero (`NaN` equals `NaN`),
 * Dates by time, RegExps by source and flags, boxed primitives by value, arrays and typed arrays by index, Maps and
 * Sets by their entries in any order, other objects by their own enumerable keys (symbols too) when both have the same
 * constructor. Errors compare by name and message; functions, WeakMaps and the like only by identity. Cycles are
 * handled. Works on Vue's reactive proxies, which expose their target's keys.
 */
export function isEqual(a: unknown, b: unknown): boolean {
  return equal(a, b, new Map())
}

function equal(a: unknown, b: unknown, seen: Map<object, object>): boolean {
  if (a === b || (Number.isNaN(a) && Number.isNaN(b))) {
    return true
  }

  // A boxed primitive equals its primitive (`Object('a')` and `'a'`), as in lodash: the tags below compare them
  if (a === null || b === null || (typeof a !== 'object' && typeof b !== 'object')) {
    return false
  }

  const tag = Object.prototype.toString.call(a)

  if (tag !== Object.prototype.toString.call(b)) {
    return false
  }

  // A cycle: assume equal while the pair is being compared
  if (seen.get(a as object) === b) {
    return true
  }

  switch (tag) {
    case '[object Date]':
    case '[object Number]':
    case '[object String]':
    case '[object Boolean]': {
      // Dates by time, boxed primitives by value (`valueOf`), both by SameValueZero
      const x = new Object(a).valueOf()
      const y = new Object(b).valueOf()

      return x === y || (Number.isNaN(x) && Number.isNaN(y))
    }

    case '[object RegExp]':
      return String(a) === String(b)

    case '[object Temporal.PlainDate]':
    case '[object Temporal.PlainTime]':
    case '[object Temporal.PlainDateTime]':
    case '[object Temporal.ZonedDateTime]':
    case '[object Temporal.Instant]':
    case '[object Temporal.PlainYearMonth]':
    case '[object Temporal.PlainMonthDay]':
      return (a as { equals: (other: unknown) => boolean }).equals(b)

    case '[object Temporal.Duration]':
      return String(a) === String(b)

    case '[object Error]':
      return (a as Error).name === (b as Error).name && (a as Error).message === (b as Error).message

    case '[object ArrayBuffer]':
      return equalIndexed(new Uint8Array(a as ArrayBuffer), new Uint8Array(b as ArrayBuffer), seen)

    case '[object DataView]':
      return equalIndexed(
        new Uint8Array((a as DataView).buffer, (a as DataView).byteOffset, (a as DataView).byteLength),
        new Uint8Array((b as DataView).buffer, (b as DataView).byteOffset, (b as DataView).byteLength),
        seen,
      )
  }

  // Past the tags above, a primitive never equals an object
  if (typeof a !== 'object' || typeof b !== 'object') {
    return false
  }

  seen.set(a, b)

  try {
    if (Array.isArray(a) || ArrayBuffer.isView(a)) {
      return equalIndexed(a as ArrayLike<unknown>, b as ArrayLike<unknown>, seen)
    }

    if (a instanceof Map) {
      const other = b as Map<unknown, unknown>

      if (a.size !== other.size) {
        return false
      }

      for (const [key, value] of a) {
        if (!other.has(key) || !equal(value, other.get(key), seen)) {
          return false
        }
      }

      return true
    }

    if (a instanceof Set) {
      const other = b as Set<unknown>

      if (a.size !== other.size) {
        return false
      }

      const rest = [...other]

      for (const value of a) {
        const index = rest.findIndex(item => equal(value, item, seen))

        if (index === -1) {
          return false
        }

        rest.splice(index, 1)
      }

      return true
    }

    if (tag !== '[object Object]' && tag !== '[object Arguments]') {
      return false
    }

    // Instances of different classes differ; `Object` of any realm is alike (`Object instanceof Object`), as in lodash
    const ctorA = (a as object).constructor
    const ctorB = (b as object).constructor
    const isOwnInstance = (ctor: unknown) => typeof ctor === 'function' && ctor instanceof ctor

    if (ctorA !== ctorB && 'constructor' in a && 'constructor' in b && !(isOwnInstance(ctorA) && isOwnInstance(ctorB))) {
      return false
    }

    const keysA = ownKeys(a as object)
    const keysB = ownKeys(b as object)

    if (keysA.length !== keysB.length) {
      return false
    }

    return keysA.every(key => Object.prototype.propertyIsEnumerable.call(b, key)
      && equal((a as Record<PropertyKey, unknown>)[key], (b as Record<PropertyKey, unknown>)[key], seen))
  } finally {
    seen.delete(a)
  }
}

function equalIndexed(a: ArrayLike<unknown>, b: ArrayLike<unknown>, seen: Map<object, object>) {
  if (a.length !== b.length) {
    return false
  }

  for (let index = 0; index < a.length; index++) {
    if (!equal(a[index], b[index], seen)) {
      return false
    }
  }

  return true
}

function ownKeys(object: object): PropertyKey[] {
  const symbols = Object.getOwnPropertySymbols(object)
    .filter(symbol => Object.prototype.propertyIsEnumerable.call(object, symbol))

  return [...Object.keys(object), ...symbols]
}
