import { describe, expect, it } from 'vitest'

import { parseBool } from '../app/utils/boolean-value'

// The Table's check, its in-place toggle, the boolean editor and formatValue's
// "Yes"/"No" all read a boolean through this rule (card #248).
describe('parseBool', () => {
  it.each([
    [' TRUE ', true],
    [1, true],
    ['False', false],
    [0, false],
  ])('reads %j as %j', (value, expected) => {
    expect(parseBool(value)).toBe(expected)
  })
})
