import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, reactive } from 'vue'
import type { EffectScope } from 'vue'
import { useRefReset } from './useRefReset'

const scopes: EffectScope[] = []

function createReset<T>(create: () => T): T {
  const scope = effectScope()
  scopes.push(scope)

  return scope.run(create)!
}

afterEach(() => {
  scopes.splice(0).forEach(scope => scope.stop())
})

describe('useRefReset without a component instance', () => {
  it('isolates nested drafts and synchronizes objects and arrays without replacing their identity', () => {
    const object = reactive({ nested: { value: 1 } })
    const objectState = createReset(() => useRefReset(() => object))
    objectState.model.value.nested.value = 2
    expect(object.nested.value).toBe(1)
    objectState.reset()
    expect(objectState.model.value.nested.value).toBe(1)
    objectState.model.value.nested.value = 3
    objectState.syncToOrigin()
    expect(object.nested.value).toBe(3)
    objectState.model.value.nested.value = 4
    expect(object.nested.value).toBe(3)

    const array = reactive([{ value: 1 }])
    const onSyncToOrigin = vi.fn()
    const arrayState = createReset(() => useRefReset(() => array, { onSyncToOrigin }))
    arrayState.model.value.push({ value: 2 })
    arrayState.syncToParent(undefined, false)
    expect(array).toEqual([{ value: 1 }, { value: 2 }])
    expect(onSyncToOrigin.mock.calls[0]![0]).toBe(array)
    arrayState.reset()
    expect(arrayState.model.value).toEqual([{ value: 1 }])
    expect(array).toHaveLength(2)
    arrayState.model.value[0]!.value = 99
    expect(array[0]!.value).toBe(1)
    arrayState.syncFromParent()
    expect(arrayState.model.value).toEqual(array)
    expect(onSyncToOrigin).toHaveBeenCalledTimes(1)
  })
})
