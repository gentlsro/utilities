import type { DataType } from '$dataType'
import { z } from 'zod'
import { ZOD_VALIDATORS } from '../constants/zod-validators'
import { $t } from '../utils/$t'
import { isNil } from '../../shared/utils/object-path'

export type JsonLiteral = string | number | boolean

export type JsonFieldRules = {
  required?: boolean
  minLength?: number
  maxLength?: number
  min?: number
  max?: number
  pattern?: string | RegExp
  enum?: readonly JsonLiteral[]
  array?: boolean
}

function withBounds<T extends z.ZodNumber | z.ZodString>(schema: T, rules: JsonFieldRules): T {
  let next = schema
  if (typeof rules.minLength === 'number') {
    next = next.min(rules.minLength) as T
  }
  if (typeof rules.maxLength === 'number') {
    next = next.max(rules.maxLength) as T
  }
  if (typeof rules.min === 'number') {
    next = next.min(rules.min) as T
  }
  if (typeof rules.max === 'number') {
    next = next.max(rules.max) as T
  }

  return next
}

function baseSchema(rules: JsonFieldRules, dataType: DataType): z.ZodType {
  if (rules.enum && rules.enum.length > 0) {
    return z.literal([...rules.enum])
  }

  switch (dataType) {
    case 'number':
      return withBounds(z.number(), rules)

    case 'boolean':
      return z.boolean()

    case 'string': {
      const bounded = withBounds(z.string(), rules)
      if (!rules.pattern) {
        return bounded
      }

      return bounded.regex(typeof rules.pattern === 'string' ? new RegExp(rules.pattern) : rules.pattern)
    }

    case 'date':
      return z.custom<Datetime>().refine(value => ZOD_VALIDATORS.validDate(value))

    default:
      return z.unknown()
  }
}

export function buildZodFromJson(payload: {
  schema: JsonFieldRules
  dataType: DataType
}): z.ZodType {
  const { schema: rules, dataType } = payload
  let zodSchema = baseSchema(rules, dataType)

  if (rules.array) {
    zodSchema = zodSchema.array()
  }

  if (!rules.required) {
    zodSchema = zodSchema.nullish()
  }

  if (rules.required && dataType === 'custom') {
    zodSchema = zodSchema.refine(val => !isNil(val), {
      error: () => $t('zod.errors.required'),
    })
  }

  return zodSchema
}
