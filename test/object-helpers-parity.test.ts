import { describe, expect, it } from 'vitest'
import { reactive } from 'vue'
import * as lodash from 'lodash-es'
import { get, has, isEmpty, isNil, isPlainObject, omit, pick, set, toPath } from '../shared/utils/object-path'
import { isEqual } from '../shared/utils/is-equal'
import { merge, mergeDeepWith } from '../shared/utils/merge'

// The native helpers against lodash (while it is still installed), on the shapes the layers pass

class Point {
  constructor(public x: number, public y: number) {}
}

class OtherPoint {
  constructor(public x: number, public y: number) {}
}

const source = { 'a': { b: [{ c: 1 }, { c: null }], d: undefined }, 'a.b': 'dotted key', 'list': [10, 20], 'x y': { z: 2 } }

describe('object helper parity with lodash', () => {
  it.each([
    'a.b[0].c',
    'a.b.1.c',
    'a.b[1].c',
    'a.d',
    'a.missing.deep',
    'a.b',
    'list[1]',
    'list.5',
    '["x y"].z',
    'x y',
    ['a', 'b', '0', 'c'],
    ['a.b'],
    'a[\'b\'][0]',
    '',
    0,
  ])('get %j', path => {
    expect(get(source, path as never)).toEqual(lodash.get(source, path as never))
    expect(get(source, path as never, 'fallback')).toEqual(lodash.get(source, path as never, 'fallback'))
  })

  it.each(['a', 'a.b', 'a.b[0].c', 'a.d', 'a.b', 'missing', 'list.1', 'toString', 'a.b.5'])('has %j', path => {
    expect(has(source, path)).toBe(lodash.has(source, path))
    expect(has(null, path)).toBe(lodash.has(null, path))
  })

  it('get on nil and primitives', () => {
    expect(get(null, 'a', 1)).toBe(lodash.get(null, 'a', 1))
    expect(get(undefined, 'a')).toBe(lodash.get(undefined, 'a'))
    expect(get('abc', 'length')).toBe(lodash.get('abc', 'length'))
    expect(get({ a: null }, 'a', 5)).toBe(lodash.get({ a: null }, 'a', 5))
  })

  it.each(['a.b[0].c', 'a["b c"].d', 'a.0.b', '[0].a', 'a..b', '.a', 'a[-1]'])('toPath %j', path => {
    expect(toPath(path)).toEqual(lodash.toPath(path))
  })

  it.each([
    ['a.b.c', 1],
    ['a[0].b', 2],
    ['a.0.b', 3],
    [['a', '1'], 4],
    ['x', 5],
    ['list[2]', 6],
    ['nested.deep.0.key', 7],
  ])('set %j', (path, value) => {
    const mine = { list: [1], x: 0 }
    const theirs = { list: [1], x: 0 }

    expect(set(mine, path as never, value)).toBe(mine)
    lodash.set(theirs, path as never, value)
    expect(mine).toEqual(theirs)
    expect(Array.isArray(get(mine, toPath(path as never).slice(0, 1)))).toBe(Array.isArray(lodash.get(theirs, toPath(path as never).slice(0, 1))))
  })

  it('set over primitives and on primitives', () => {
    const mine = { a: 1 }
    const theirs = { a: 1 }

    set(mine, 'a.b', 2)
    lodash.set(theirs, 'a.b', 2)
    expect(mine).toEqual(theirs)
    expect(set(null, 'a', 1)).toBe(lodash.set(null as never, 'a', 1))
  })

  it('pick and omit', () => {
    const obj = { a: 1, b: { c: 2, d: 3 }, e: undefined, f: [1, 2] }

    expect(pick(obj, 'a', 'e', 'missing')).toEqual(lodash.pick(obj, 'a', 'e', 'missing'))
    expect(pick(obj, ['a', 'b.c'])).toEqual(lodash.pick(obj, ['a', 'b.c']))
    expect(pick(null, 'a')).toEqual(lodash.pick(null, 'a'))
    expect(omit(obj, 'a', 'b.c')).toEqual(lodash.omit(obj, 'a', 'b.c'))
    expect(omit(obj, ['f', 'missing.deep'])).toEqual(lodash.omit(obj, ['f', 'missing.deep']))
    expect(omit(obj, 'b.c')).not.toBe(obj)
    expect(obj.b.c).toBe(2)
  })

  it.each([
    null,
    undefined,
    '',
    'a',
    [],
    [1],
    {},
    { a: 1 },
    new Map(),
    new Map([[1, 1]]),
    new Set(),
    new Set([1]),
    0,
    1,
    true,
    new Uint8Array(0),
    new Uint8Array(2),
    new Date(),
  ])('isEmpty %#', value => {
    expect(isEmpty(value)).toBe(lodash.isEmpty(value))
  })

  it.each([null, undefined, 0, '', false, {}, Object.create(null), new Point(1, 2), [], new Date()])('isNil / isPlainObject %#', value => {
    expect(isNil(value)).toBe(lodash.isNil(value))
    expect(isPlainObject(value)).toBe(lodash.isPlainObject(value))
  })

  const cyclicA: Record<string, unknown> = { a: 1 }
  cyclicA.self = cyclicA
  const cyclicB: Record<string, unknown> = { a: 1 }
  cyclicB.self = cyclicB
  const symbol = Symbol('s')

  it.each([
    [1, 1],
    [1, '1'],
    [Number.NaN, Number.NaN],
    [0, -0],
    [null, undefined],
    ['a', 'a'],
    [{ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }],
    [{ a: 1 }, { a: 1, b: undefined }],
    [[1, 2], [2, 1]],
    [new Date(1), new Date(1)],
    [new Date(1), new Date(2)],
    [new Date(Number.NaN), new Date(Number.NaN)],
    [/a/g, /a/g],
    [/a/g, /a/i],
    [new Map([[1, { a: 1 }]]), new Map([[1, { a: 1 }]])],
    [new Map([[1, 1]]), new Map([[1, 2]])],
    [new Set([1, { a: 1 }]), new Set([{ a: 1 }, 1])],
    [new Set([1]), new Set([2])],
    [new Point(1, 2), new Point(1, 2)],
    [new Point(1, 2), new OtherPoint(1, 2)],
    [new Point(1, 2), { x: 1, y: 2 }],
    [Object.create(null), {}],
    [cyclicA, cyclicB],
    [{ [symbol]: 1 }, { [symbol]: 1 }],
    [{ [symbol]: 1 }, { [symbol]: 2 }],
    [Array.from({ length: 3 }), [undefined, undefined, undefined]],
    [new Uint8Array([1, 2]), new Uint8Array([1, 2])],
    [new Object(1), new Object(1)],
    [new Object('a'), 'a'],
    [new Error('x'), new Error('x')],
    [() => {}, () => {}],
    [[], {}],
    [{ a: new Date(5) }, { a: new Date(5) }],
  ])('isEqual %#', (a, b) => {
    expect(isEqual(a, b)).toBe(lodash.isEqual(a, b))
  })

  it('isEqual on reactive proxies', () => {
    const value = { a: [1, { b: new Date(1) }], m: new Map([[1, 2]]) }

    expect(isEqual(reactive(structuredClone(value)), value)).toBe(lodash.isEqual(reactive(structuredClone(value)), value))
    expect(isEqual(reactive({ a: 1 }), { a: 2 })).toBe(false)
  })

  it.each([
    [{ a: 1, b: { c: 1, d: [1, 2, 3] } }, { b: { c: 2, d: [9] }, e: undefined }],
    [{ a: { b: 1 } }, { a: undefined }],
    [{}, { a: undefined }],
    [{ a: [1, { x: 1 }] }, { a: [undefined, { y: 2 }] }],
    [{ a: 1 }, { a: { b: 2 } }],
    [{ a: { b: 2 } }, { a: 1 }],
    [{ a: new Date(1) }, { a: { b: 1 } }],
    [{ a: { b: 1 } }, { a: new Date(2) }],
    [{ a: new Point(1, 2) }, { a: { x: 5 } }],
    [{ a: null }, { a: { b: 1 } }],
    [{ a: [1, 2] }, { a: { 0: 5 } }],
    [{ a: { 0: 5 } }, { a: [1, 2] }],
  ])('merge %#', (target, source) => {
    const mine = structuredClone(target)
    const theirs = structuredClone(target)
    const result = merge(mine, structuredClone(source))

    expect(result).toBe(mine)
    expect(mine).toEqual(lodash.merge(theirs, structuredClone(source)))
  })

  it('merge keeps the target objects, several sources, nil target, and a customizer', () => {
    const nested = { c: 1 }
    const target = { b: nested }

    merge(target, { b: { d: 2 } }, { b: { e: 3 } })
    expect(target.b).toBe(nested)
    expect(target).toEqual(lodash.merge({ b: { c: 1 } }, { b: { d: 2 } }, { b: { e: 3 } }))
    expect(merge(undefined, { a: 1 })).toEqual(lodash.merge(undefined, { a: 1 }))

    const replaceArrays = (_: unknown, value: unknown) => (Array.isArray(value) ? value : undefined)
    const mine = mergeDeepWith({ a: [1, 2, 3], b: { c: 1 } }, [{ a: [9], b: { d: 1 } }], replaceArrays)

    expect(mine).toEqual(lodash.mergeWith({ a: [1, 2, 3], b: { c: 1 } }, { a: [9], b: { d: 1 } }, replaceArrays))
  })

  it('merge into reactive objects', () => {
    const state = reactive({ a: { b: 1 }, list: [1, 2] })

    merge(state, { a: { c: 2 }, list: [3] })
    expect(state).toEqual({ a: { b: 1, c: 2 }, list: [3, 2] })
  })
})
