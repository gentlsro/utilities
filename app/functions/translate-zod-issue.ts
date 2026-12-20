import type { z } from 'zod'
import { tryUseNuxtApp } from '#app/nuxt'

function boundOrigin(origin: string) {
  return origin === 'int' || origin === 'bigint' ? 'number' : origin
}

function boundKind(issue: { exact?: boolean, inclusive?: boolean }) {
  if (issue.exact) {
    return 'exact'
  }

  return issue.inclusive === false ? 'not_inclusive' : 'inclusive'
}

export const translateZodIssue: z.core.$ZodErrorMap<z.core.$ZodIssue> = issue => {
  const { $i18n } = tryUseNuxtApp() ?? {}
  const locale = $i18n?.locale?.value

  function translate(key: string, params?: Record<string, unknown>): string | undefined {
    if (!$i18n) {
      return key
    }
    if (!$i18n.te(key, locale)) {
      return undefined
    }

    return $i18n.t(key, params ?? {}, { locale })
  }

  let message: string | undefined

  switch (issue.code) {
    case 'invalid_type':
      if (issue.input === undefined) {
        message = translate('zod.errors.invalid_type_received_undefined')
      } else {
        const expected = translate(`zod.types.${issue.expected}`) ?? issue.expected
        message = translate('zod.errors.invalid_type', { expected })
      }

      break

    case 'unrecognized_keys':
      message = translate('zod.errors.unrecognized_keys', {
        keys: issue.keys.join(', '),
        count: issue.keys.length,
      })

      break

    case 'invalid_union':
      message = translate('zod.errors.invalid_union')

      break

    case 'invalid_value':
      message = translate('zod.errors.invalid_value', {
        expected: issue.values.join(', '),
        received: issue.input,
      })

      break

    case 'too_small':
      message = translate(
        ['zod.errors.too_small', boundOrigin(String(issue.origin)), boundKind(issue)].join('.'),
        { minimum: String(issue.minimum) },
      )

      break

    case 'too_big':
      message = translate(
        ['zod.errors.too_big', boundOrigin(String(issue.origin)), boundKind(issue)].join('.'),
        { maximum: String(issue.maximum) },
      )

      break

    case 'invalid_format':
      message = translate(`zod.invalid_format.${issue.format}`, {
        prefix: issue.prefix,
        suffix: issue.suffix,
        regex: issue.pattern,
      })

      break

    case 'custom':
      message = translate('zod.errors.custom', {
        value: JSON.stringify(issue.params?.i18n ?? {}, null, 2),
      })

      break

    case 'not_multiple_of':
      message = translate('zod.errors.not_multiple_of', {
        multipleOf: issue.divisor,
      })

      break

    default:
      return undefined
  }

  return message !== undefined ? { message } : undefined
}
