import { describe, expect, it } from 'vitest'

import { isBooleanDataType, parseBool } from '../app/utils/boolean-value'

// The Table's check, its in-place toggle, the boolean editor and formatValue's
// "Yes"/"No" all read a boolean through this rule (card #248).
describe('parseBool', () => {
  it.each([
    ...[true, 1, '1', 'true', ' TRUE '].map(value => [value, true]),
    ...[false, 0, '0', 'false', 'False'].map(value => [value, false]),
  ])('reads %j as %j', (value, expected) => {
    expect(parseBool(value)).toBe(expected)
  })

  it.each([null, undefined, '', 2, -1, '2', 'yes', 'no', {}, []])('reads %j as neither', value => {
    expect(parseBool(value)).toBeNull()
  })
})

describe('isBooleanDataType', () => {
  it.each(['boolean', 'bool', 'booleanSimple', 'boolSimple'])('accepts %s', dataType => {
    expect(isBooleanDataType(dataType)).toBe(true)
  })

  it.each([undefined, 'string', 'number', 'booleanish', 'Simple'])('rejects %s', dataType => {
    expect(isBooleanDataType(dataType)).toBe(false)
  })
})
