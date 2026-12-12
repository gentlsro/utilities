// Failure modes: rejection wraps the original error in a Ref; one request's error contaminates another's callback;
// an overlapping request clears loading while work remains; a callback throws and leaves loading/memoization stuck.
import { ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'

vi.mock('$utilsConfig', () => ({ utilsConfig: { fn: {} } }))
vi.stubGlobal('ref', ref)

const { useFn } = await import('../app/composables/useFn')

describe('useFn request failures', () => {
  it('clears loading and memoization when an error callback throws', async () => {
    const request = useFn()
    const failure = new Error('request failed')
    const callbackFailure = new Error('callback failed')

    await expect(request.fn(async () => {
      throw failure
    }, {
      fnId: 'upload-retry',
      onError: () => {
        throw callbackFailure
      },
    })).rejects.toBe(callbackFailure)
    expect(request.isLoading.value).toBe(false)
    await expect(request.fn(async () => 'retry succeeded', { fnId: 'upload-retry' })).resolves.toBe('retry succeeded')
  })
})
