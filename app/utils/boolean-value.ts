// One rule for what a boolean data type counts as true or false: the formatted
// text ("Yes"/"No"), the Table's check and in-place toggle, and the boolean
// editor read the same value, so a cell never shows "Yes" beside an empty box.

/** gentl's boolean data types: `boolean`, `bool` and their `…Simple` variants. */
export function isBooleanDataType(dataType?: string) {
  const base = dataType?.replace(/Simple$/, '')

  return base === 'boolean' || base === 'bool'
}

/**
 * Reads a boolean leniently, as an API or a CSV sends it: `true`/`false`,
 * `1`/`0` and the text `'true'`, `'false'`, `'1'`, `'0'` (trimmed, any case).
 * Anything else (`null`, `''`, `2`, `'yes'`) is `null`: neither true nor false.
 */
export function parseBool(value: unknown): boolean | null {
  if (typeof value === 'boolean') {
    return value
  }

  if (value === 1 || value === 0) {
    return value === 1
  }

  if (typeof value !== 'string') {
    return null
  }

  const text = value.trim().toLowerCase()

  if (text === 'true' || text === '1') {
    return true
  }

  if (text === 'false' || text === '0') {
    return false
  }

  return null
}
