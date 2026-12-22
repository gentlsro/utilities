import { type } from 'arktype'
import { afterEach, describe, expect, it } from 'vitest'
import { z } from 'zod'

import { buildZodFromJson } from '../app/functions/build-zod-from-json'
import { translateZodIssue } from '../app/functions/translate-zod-issue'
import { $t } from '../app/utils/$t'
import { arkError, translateArkError } from '../shared/utils/translate-ark-error'

async function setLocale(code: 'en-US' | 'cs-CZ') {
  const { $i18n } = useNuxtApp()
  await $i18n.setLocale(code)
}

function arkMessage(schema: ReturnType<typeof type>, value: unknown) {
  const res = schema(value)
  if (!(res instanceof type.errors)) {
    return undefined
  }

  return translateArkError(res[0]!, $t)
}

function zodMessage(schema: z.ZodType, value: unknown) {
  const res = schema.safeParse(value, { error: translateZodIssue })

  return res.success ? undefined : res.error.issues[0]?.message
}

afterEach(async () => {
  await setLocale('en-US')
})

describe('translateZodIssue', () => {
  it('selects exact messages for .length(n) and maps int/bigint origins to number', async () => {
    expect(zodMessage(z.string().length(5), 'ab')).toBe('Text must contain exactly 5 character(s)')
    expect(zodMessage(z.array(z.string()).length(2), ['a'])).toBe('Array must contain exactly 2 item(s)')
    expect(zodMessage(z.int().min(5), 1)).toBe('Number must be greater than or equal to 5')
    expect(zodMessage(z.bigint().min(5n), 1n)).toBe('Number must be greater than or equal to 5')

    await setLocale('cs-CZ')
    expect(zodMessage(z.string().length(5), 'ab')).toBe('Text musí obsahovat přesně 5 znak/znaků')
    expect(zodMessage(z.bigint().min(5n), 1n)).toBe('Číslo musí být větší nebo rovno 5')
  })

  it('is the error map of every schema, without the schema naming it', () => {
    expect(z.string().length(5).safeParse('ab').error?.issues[0]?.message).toBe('Text must contain exactly 5 character(s)')
  })

  it('falls back to Zod messages for unmapped formats and preserves custom schema messages', () => {
    expect(zodMessage(z.ipv4(), 'not-an-ip')).toBe('Invalid IPv4 address')
    expect(zodMessage(z.email('Ask the account owner'), 'bad')).toBe('Ask the account owner')
  })

  it('uses exclusive Czech phrasing for not_inclusive too_small strings and arrays', async () => {
    await setLocale('cs-CZ')
    expect(translateZodIssue({ code: 'too_small', origin: 'string', minimum: 2, inclusive: false, input: 'ab' } as any))
      .toEqual({ message: 'Text musí obsahovat více než 2 znak/znaků' })
    expect(translateZodIssue({ code: 'too_small', origin: 'array', minimum: 2, inclusive: false, input: ['a', 'b'] } as any))
      .toEqual({ message: 'Pole musí obsahovat více než 2 prvek/prvků' })
  })
})

describe('translateArkError', () => {
  it('translates ArkType 2.2 codes (divisor, exactLength, proto, exclusive bounds, unit/union, url, uuid)', async () => {
    expect(arkMessage(type('string.uuid'), 'nope')).toBe('Invalid UUID')
    expect(arkMessage(type('string.url'), 'nope')).toBe('Invalid URL')
    expect(arkMessage(type('string.email'), 'nope')).toBe('Invalid email address')
    expect(arkMessage(type('number.integer'), 1.5)).toBe('Must be an integer')
    expect(arkMessage(type('number % 3'), 4)).toBe('Must be divisible by 3')
    expect(arkMessage(type('string == 5'), 'ab')).toBe('Must be exactly 5 characters')
    expect(arkMessage(type('string[] == 2'), ['a'])).toBe('Must contain exactly 2 item(s)')
    expect(arkMessage(type({ d: 'Date' }), { d: null })).toBe('Required')
    expect(arkMessage(type({ d: 'Date' }), { d: 'not-a-date' })).toBe('Must be a date')
    expect(arkMessage(type('number > 1'), 1)).toBe('Must be greater than 1')
    expect(arkMessage(type('number < 10'), 10)).toBe('Must be less than 10')
    expect(arkMessage(type('"a"'), 'b')).toBe('Expected one of the values: a')
    expect(arkMessage(type('"a"|"b"'), 'c')).toBe('Expected one of the values: a, b')

    await setLocale('cs-CZ')
    expect(arkMessage(type('string.uuid'), 'nope')).toBe('Neplatný UUID')
    expect(arkMessage(type('string.url'), 'nope')).toBe('Neplatná URL')
    expect(arkMessage(type('number.integer'), 1.5)).toBe('Musí být celé číslo')
    expect(arkMessage(type('string == 5'), 'ab')).toBe('Musí obsahovat přesně 5 znaků')
    expect(arkMessage(type({ d: 'Date' }), { d: 'not-a-date' })).toBe('Musí být datum')
    expect(arkMessage(type('number > 1'), 1)).toBe('Musí být více než 1')
    expect(arkMessage(type('"a"|"b"'), 'c')).toBe('Očekává se jedna z hodnot: a, b')
  })

  it('preserves explicit custom messages from configure, reject, and arkError', () => {
    const configured = type('string >= 3').configure({ message: () => 'Custom configured message' })
    const plainReject = type('string').narrow((_, ctx) => ctx.reject({ message: 'Enter a work email' }))
    const helperReject = type('string').narrow((_, ctx) => ctx.reject(arkError({ message: 'Custom email helper' })))

    expect(arkMessage(configured, 'a')).toBe('Custom configured message')
    expect(arkMessage(plainReject, 'x')).toBe('Enter a work email')
    expect(arkMessage(helperReject, 'x')).toBe('Custom email helper')
  })
})

describe('buildZodFromJson', () => {
  it('applies zero bounds, supports enum literals and string patterns, and skips incompatible rules', () => {
    const nonPositive = buildZodFromJson({ dataType: 'number', schema: { required: true, max: 0, pattern: '^\\d+$' } })
    expect(nonPositive.safeParse(0).success).toBe(true)
    expect(nonPositive.safeParse(1).success).toBe(false)

    const nonNegative = buildZodFromJson({ dataType: 'number', schema: { required: true, min: 0 } })
    expect(nonNegative.safeParse(0).success).toBe(true)
    expect(nonNegative.safeParse(-1).success).toBe(false)

    const allowed = buildZodFromJson({ dataType: 'string', schema: { required: true, enum: ['a', 'b'] } })
    expect(allowed.safeParse('a').success).toBe(true)
    expect(allowed.safeParse('c').success).toBe(false)

    const pattern = buildZodFromJson({ dataType: 'string', schema: { required: true, pattern: '^[a-z]+$' } })
    expect(pattern.safeParse('abc').success).toBe(true)
    expect(pattern.safeParse('123').success).toBe(false)

    const bool = buildZodFromJson({ dataType: 'boolean', schema: { required: true, max: 5, minLength: 1 } })
    expect(bool.safeParse(true).success).toBe(true)
  })

  it('evaluates required custom error messages at parse time so locale switches take effect', async () => {
    const schema = buildZodFromJson({ dataType: 'custom', schema: { required: true } })
    expect(schema.safeParse(undefined).error?.issues[0]?.message).toBe('Required')

    await setLocale('cs-CZ')
    expect(schema.safeParse(undefined).error?.issues[0]?.message).toBe('Povinné')
  })
})
