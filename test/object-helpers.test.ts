import { describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import { isEqual } from '../shared/utils/is-equal'
import { merge } from '../shared/utils/merge'

describe('reactive object helpers', () => {
  it('isEqual on reactive proxies', () => {
    const value = { a: [1, { b: new Date(1) }], m: new Map([[1, 2]]) }

    expect(isEqual(reactive(structuredClone(value)), value)).toBe(true)
    expect(isEqual(reactive({ a: 1 }), { a: 2 })).toBe(false)
  })

  it('merge into reactive objects', () => {
    const state = reactive({ a: { b: 1 }, list: [1, 2] })

    merge(state, { a: { c: 2 }, list: [3] })
    expect(state).toEqual({ a: { b: 1, c: 2 }, list: [3, 2] })
  })
})
