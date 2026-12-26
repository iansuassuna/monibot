import { describe, expect, test } from 'bun:test'
import { KeyedQueue } from './keyed-queue'

describe('KeyedQueue', () => {
  test('two entries at once see each other’s work, so only the first creates', async () => {
    const queue = new KeyedQueue()
    const created: string[] = []
    const createOnce = async (name: string) => {
      const exists = created.length > 0
      await Bun.sleep(5)
      if (!exists) created.push(name)
    }
    await Promise.all([
      queue.run('room', () => createOnce('first')),
      queue.run('room', () => createOnce('second')),
    ])
    expect(created).toEqual(['first'])
  })

  test('a failure reaches its caller only, and the next task still runs', async () => {
    const queue = new KeyedQueue()
    const failed = queue.run('room', async () => {
      throw new Error('LiveKit is down')
    })
    const next = queue.run('room', async () => 'done')
    await expect(failed).rejects.toThrow('LiveKit is down')
    expect(await next).toBe('done')
  })

  test('a task that hangs holds up its own key only, and nothing is kept once idle', async () => {
    const queue = new KeyedQueue()
    const { promise, resolve } = Promise.withResolvers<void>()
    const hanging = queue.run('a', () => promise)
    expect(await queue.run('b', async () => 'b')).toBe('b')
    resolve()
    await hanging
    await Bun.sleep(0)
    expect(queue.size).toBe(0)
  })
})
