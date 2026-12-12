import { computed, effectScope, ref, watch } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useAsyncQueue } from '../app/composables/useAsyncQueue'

vi.stubGlobal('computed', computed)
vi.stubGlobal('ref', ref)
vi.stubGlobal('watch', watch)

function withQueue<T>(
  run: (queue: ReturnType<typeof useAsyncQueue>) => Promise<T>,
) {
  const scope = effectScope()
  const queue = scope.run(() => useAsyncQueue())

  if (!queue) {
    throw new Error('Failed to create async queue')
  }

  return run(queue).finally(() => scope.stop())
}

describe('useAsyncQueue', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('does not stall the queue when revert throws', async () => {
    await withQueue(async queue => {
      const failed = queue.enqueue({
        id: 'fail',
        fnc: async () => {
          throw new Error('nope')
        },
        revert: async () => {
          throw new Error('revert-fail')
        },
      })
      const later = queue.enqueue({
        id: 'ok',
        fnc: async () => 'done',
      })

      await expect(failed).rejects.toThrow('nope')
      await expect(later).resolves.toBe('done')
    })
  })

  it('resolves whenIdle after the last item', async () => {
    await withQueue(async queue => {
      let finished = false

      void queue.enqueue({
        id: 'slow',
        fnc: async () => {
          await new Promise(resolve => setTimeout(resolve, 20))
          finished = true
        },
      })

      await queue.whenIdle()
      expect(finished).toBe(true)
    })
  })
})
