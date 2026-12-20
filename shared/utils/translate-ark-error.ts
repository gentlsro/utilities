import type { ArkError } from 'arktype'

// Extended error type to access runtime properties that arktype provides
type ArkErrorExtended = ArkError & {
  rule?: unknown
  exclusive?: boolean
  actual?: string
  expected?: string
  description?: string
  problem?: string
  proto?: { name?: string }
  unit?: unknown
  errors?: ArkErrorExtended[]
  meta?: { message?: unknown }
}

/**
 * Utility to create a custom arktype error
 * Usage in .narrow():
 *   ctx.reject(arkError({ message: $t('ark.errors.passwordMatch'), path: ['passwordAgain'] }))
 */
type ArkCustomError = {
  expected?: string
  message?: string
  relativePath?: PropertyKey[]
  actual?: string
  problem?: string
}

export function arkError(options: {
  message: string
  path?: PropertyKey[]
  actual?: string
}): ArkCustomError {
  return {
    message: options.message,
    expected: options.message, // Also set expected for consistency
    ...(options.path && { relativePath: options.path }),
    ...(options.actual && { actual: options.actual }),
  }
}

function translateTypeError(
  err: ArkErrorExtended,
  $t: (key: string, params?: Record<string, unknown>) => string,
) {
  if (err.actual === 'undefined' || err.actual === 'null') {
    return $t('ark.errors.required')
  }

  // Normalize "a number" -> "number", "an array" -> "array", Date -> "date"
  const rawExpected = err.proto?.name
    ? err.proto.name.toLowerCase()
    : String(err.expected ?? '').replace(/^an?\s+/i, '').toLowerCase()
  const typeKey = `ark.types.${rawExpected}`
  const translatedType = $t(typeKey)

  return $t('ark.errors.type', {
    expected: translatedType !== typeKey ? translatedType : rawExpected,
  })
}

/**
 * Translates an ArkType error to a localized message.
 * Preserves explicit custom messages set via `ctx.reject({ message })`,
 * `arkError({ message })`, or `.configure({ message })`.
 */
export function translateArkError(
  error: ArkError,
  $t: (key: string, params?: Record<string, unknown>) => string,
): string {
  const err = error as ArkErrorExtended

  // Preserve explicit schema-defined custom messages before translating built-in codes.
  if ((Object.hasOwn(err, 'message') || err.meta?.message != null) && err.message) {
    return err.message
  }

  const code = err.code as string
  const expectedStr = String(err.expected ?? '').toLowerCase()
  const descriptionStr = String(err.description ?? '').toLowerCase()

  // ArkType 2.2 emits built-in format keywords as pattern/predicate errors with known descriptions.
  if (expectedStr.includes('email') || descriptionStr.includes('email')) {
    return $t('ark.errors.email')
  }
  if (code === 'predicate' || code === 'pattern') {
    if (err.description === 'a URL string') {
      return $t('ark.errors.url')
    }
    if (err.description === 'a UUID') {
      return $t('ark.errors.uuid')
    }
  }

  // ArkType reports a list's length with the codes a string's has (`minLength`, `maxLength`, `exactLength`)
  const isList = Array.isArray(err.data)

  switch (code) {
    // Length constraints
    case 'minLength':
      if (isList) {
        return $t('ark.errors.array.atLeastLength', { min: err.rule, actual: err.actual })
      }

      return $t('ark.errors.minLength', {
        min: err.rule,
        actual: err.actual,
      })

    case 'maxLength':
      if (isList) {
        return $t('ark.errors.array.atMostLength', { max: err.rule, actual: err.actual })
      }

      return $t('ark.errors.maxLength', {
        max: err.rule,
        actual: err.actual,
      })

    case 'exactLength':
      if (isList) {
        return $t('ark.errors.array.exactlyLength', { length: err.rule, actual: err.actual })
      }

      return $t('ark.errors.exactLength', {
        length: err.rule,
        actual: err.actual,
      })

    // Value constraints
    case 'min':
      return $t(err.exclusive ? 'ark.errors.minExclusive' : 'ark.errors.min', {
        min: err.rule,
        actual: err.actual,
      })

    case 'max':
      return $t(err.exclusive ? 'ark.errors.maxExclusive' : 'ark.errors.max', {
        max: err.rule,
        actual: err.actual,
      })

    // Type errors
    case 'domain':
    case 'proto':
      return translateTypeError(err, $t)

    // Required/missing
    case 'required':
    case 'missing':
      return $t('ark.errors.required')

    // Format validations
    case 'email':
    case 'string.email':
      return $t('ark.errors.email')

    case 'url':
    case 'string.url':
      return $t('ark.errors.url')

    case 'uuid':
    case 'string.uuid':
      return $t('ark.errors.uuid')

    case 'regex':
    case 'pattern':
      return $t('ark.errors.pattern', {
        pattern: err.rule,
      })

    case 'date':
    case 'string.date':
    case 'string.date.iso':
    case 'before':
    case 'after':
      return $t('ark.errors.date')

    // Literal / union errors
    case 'unit':
      return $t('ark.errors.oneOf', {
        expected: String(err.unit ?? err.expected ?? ''),
      })

    case 'union': {
      const branches = err.errors ?? []
      if (branches.length && branches.every(branch => branch.code === 'unit')) {
        return $t('ark.errors.oneOf', {
          expected: branches.map(branch => String(branch.unit)).join(', '),
        })
      }

      return $t('ark.errors.union')
    }

    // Array constraints
    case 'atLeastLength':
    case 'array.atLeastLength':
      return $t('ark.errors.array.atLeastLength', {
        min: err.rule,
        actual: err.actual,
      })

    case 'atMostLength':
    case 'array.atMostLength':
      return $t('ark.errors.array.atMostLength', {
        max: err.rule,
        actual: err.actual,
      })

    case 'exactlyLength':
    case 'array.exactlyLength':
      return $t('ark.errors.array.exactlyLength', {
        length: err.rule,
        actual: err.actual,
      })

    // Number constraints
    case 'divisor':
      return err.rule === 1
        ? $t('ark.errors.integer')
        : $t('ark.errors.divisibleBy', { divisor: err.rule })

    case 'divisibleBy':
      return $t('ark.errors.divisibleBy', {
        divisor: err.rule,
      })

    case 'integer':
      return $t('ark.errors.integer')

    case 'positive':
      return $t('ark.errors.positive')

    case 'negative':
      return $t('ark.errors.negative')

    // Object constraints
    case 'extraneousKey':
    case 'unrecognized':
      return $t('ark.errors.unrecognizedKey', {
        key: err.data,
      })

    // Handle predicate errors (custom narrow validations without explicit message)
    case 'predicate': {
      if (err.expected) {
        return err.expected
      }

      return $t('ark.errors.invalid')
    }

    default: {
      // Convention: try to use 'expected' as an i18n key for unknown codes too
      if (err.expected) {
        const customKey = `ark.errors.${err.expected}`
        const translated = $t(customKey)
        if (translated !== customKey) {
          return translated
        }
      }
      // Fallback: try to use the arktype's problem description
      if (err.problem) {
        return err.problem
      }
      if (err.description) {
        return $t('ark.errors.constraint', {
          constraint: err.description,
        })
      }

      return $t('ark.errors.invalid')
    }
  }
}
