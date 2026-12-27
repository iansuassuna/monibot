import { afterEach, describe, expect, test } from 'bun:test'
import { withViewTransition } from './view-transition'

const realDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
const realMatchMedia = Object.getOwnPropertyDescriptor(globalThis, 'matchMedia')

function restore(name: string, descriptor: PropertyDescriptor | undefined) {
  if (descriptor) Object.defineProperty(globalThis, name, descriptor)
  else Reflect.deleteProperty(globalThis, name)
}

function stubBrowser(startViewTransition: unknown, reducedMotion = false) {
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { startViewTransition },
  })
  Object.defineProperty(globalThis, 'matchMedia', {
    configurable: true,
    value: () => ({ matches: reducedMotion }),
  })
}

/** Like a browser: the update runs later, and a new transition skips the running one. */
function createTransitions() {
  let skipRunning: (() => void) | undefined
  let started = 0
  const start = (update: () => void) => {
    started += 1
    skipRunning?.()
    const ready = Promise.withResolvers<void>()
    const finished = Promise.withResolvers<void>()
    let updated = false
    const runUpdate = () => {
      if (updated) return
      updated = true
      try {
        update()
      } catch (error) {
        ready.reject(error)
        finished.reject(error)
      }
    }
    skipRunning = () => {
      runUpdate()
      ready.reject(new DOMException('Transition was skipped', 'AbortError'))
      finished.resolve()
    }
    queueMicrotask(runUpdate)
    return { ready: ready.promise, finished: finished.promise }
  }
  return { start, skip: () => skipRunning?.(), count: () => started }
}

async function collectUnhandledRejections(act: () => Promise<void>) {
  const unhandled: unknown[] = []
  const listener = (reason: unknown) => unhandled.push(reason)
  process.on('unhandledRejection', listener)
  await act()
  await Bun.sleep(5)
  process.off('unhandledRejection', listener)
  return unhandled
}

afterEach(() => {
  restore('document', realDocument)
  restore('matchMedia', realMatchMedia)
})

describe('withViewTransition', () => {
  test('updates at once, and once, where the API is missing', async () => {
    stubBrowser(undefined)
    let updates = 0
    const settled = withViewTransition(() => {
      updates += 1
    })
    expect(updates).toBe(1)
    await settled
    expect(updates).toBe(1)
  })

  test('starts no transition with reduced motion', async () => {
    const transitions = createTransitions()
    stubBrowser(transitions.start, true)
    let updates = 0
    await withViewTransition(() => {
      updates += 1
    })
    expect([updates, transitions.count()]).toEqual([1, 0])
  })

  test('a skipped transition still settles, without an unhandled rejection', async () => {
    const transitions = createTransitions()
    stubBrowser(transitions.start)
    let updates = 0
    const unhandled = await collectUnhandledRejections(async () => {
      const settled = withViewTransition(() => {
        updates += 1
      })
      transitions.skip()
      await settled
    })
    expect(updates).toBe(1)
    expect(unhandled).toEqual([])
  })

  test('a second change during the first applies both, in order', async () => {
    const transitions = createTransitions()
    stubBrowser(transitions.start)
    const updates: string[] = []
    const unhandled = await collectUnhandledRejections(async () => {
      const first = withViewTransition(() => updates.push('first'))
      const second = withViewTransition(() => updates.push('second'))
      await first
      transitions.skip()
      await second
    })
    expect(updates).toEqual(['first', 'second'])
    expect(unhandled).toEqual([])
  })

  test('settles when the transition itself fails', async () => {
    const transitions = createTransitions()
    stubBrowser(transitions.start)
    const unhandled = await collectUnhandledRejections(() =>
      withViewTransition(() => {
        throw new Error('update failed')
      })
    )
    expect(unhandled).toEqual([])
  })
})
