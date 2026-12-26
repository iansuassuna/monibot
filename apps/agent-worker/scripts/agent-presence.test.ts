import { describe, expect, test } from 'bun:test'
import { AgentPresence } from './agent-presence'

const LIMIT_MS = 30

describe('AgentPresence', () => {
  test('waits for an arrival', async () => {
    const presence = new AgentPresence()
    presence.update(false)
    const arrival = presence.arrival(LIMIT_MS)
    expect(presence.waiting).toBe(1)
    presence.update(true)
    await arrival
    expect(presence.waiting).toBe(0)
  })

  test('a presence taken back before the wait does not count, only the next arrival', async () => {
    const presence = new AgentPresence()
    presence.update(true)
    presence.update(false)
    let arrived = false
    const arrival = presence.arrival(LIMIT_MS).then(() => {
      arrived = true
    })
    await Promise.resolve()
    expect(arrived).toBe(false)
    presence.update(true)
    await arrival
  })

  test('an arrival before the wait is not missed', async () => {
    const presence = new AgentPresence()
    presence.update(true)
    await presence.arrival(LIMIT_MS)
    expect(presence.waiting).toBe(0)
  })

  test('gives up when nobody comes, and leaves nothing waiting', async () => {
    const presence = new AgentPresence()
    await expect(presence.arrival(LIMIT_MS)).rejects.toThrow('MoniBot did not come')
    expect(presence.waiting).toBe(0)
  })
})
