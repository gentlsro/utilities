import { describe, expect, it } from 'vitest'
import { extractObjectKeys } from './extract-object-keys'

describe('extractObjectKeys', () => {
  it('skips circular ancestors without losing shared-object paths', () => {
    const shared: Record<string, unknown> = { label: 'shared' }
    const root = { first: shared, second: shared, tail: true }
    shared.parent = root

    expect(extractObjectKeys(root, { keepObjectKeys: true })).toEqual([
      'first',
      'first.label',
      'second',
      'second.label',
      'tail',
    ])
  })

  it('preserves deeply nested fields without exhausting the call stack', () => {
    const root: Record<string, unknown> = {}
    let current = root
    for (let depth = 0; depth < 20_000; depth++) {
      const child = {}
      current.child = child
      current = child
    }
    current.value = 'deep field'

    expect(extractObjectKeys(root)).toEqual([`${'child.'.repeat(20_000)}value`])
  })
})
