import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test'
import type { SessionEvent } from '@monibot/types'
import { SessionEventHub, type SessionRecord } from './session-event-hub'

const PRESENCE_TTL_MS = 30_000
const SESSION = 'session-a'
const open: SessionRecord = { status: 'active', studentJoinedAt: null }

let hub: SessionEventHub

beforeEach(() => {
  jest.useFakeTimers()
  hub = new SessionEventHub(PRESENCE_TTL_MS)
})
afterEach(() => {
  jest.useRealTimers()
})

async function watch(sessionId = SESSION, load: () => Promise<SessionRecord> = async () => open) {
  const received: SessionEvent[] = []
  const stop = await hub.watch(sessionId, load, (event) => received.push(event))
  return { received, stop }
}
const typesOf = (events: SessionEvent[]) => events.map(({ type }) => type)

describe('SessionEventHub', () => {
  test('a late subscriber gets the current state, without what was said', async () => {
    hub.reportAgentPresence(SESSION, 'joined')
    hub.publishAgentState(SESSION, { state: 'listening', at: 1 })
    hub.publishAgentState(SESSION, {
      state: 'searching_rag',
      at: 2,
      studentTranscript: 'O que é um laço?',
      agentResponse: 'Pense numa repetição.',
      sources: [{ documentTitle: 'Aula 1', score: 0.5, excerpt: 'for', isCode: true }],
    })
    const { received } = await watch()
    expect(received).toEqual([
      {
        type: 'snapshot',
        data: { ...open, agentPresent: true, agentState: { state: 'searching_rag', at: 2 } },
      },
    ])
  })

  test('what MoniBot is saying reaches who is watching, and no later snapshot', async () => {
    hub.reportAgentPresence(SESSION, 'joined')
    const speech = { speechId: '00000000-0000-4000-8000-000000000001', at: 3, text: 'Pense em' }
    const { received } = await watch()
    expect(hub.publishAgentSpeech(SESSION, speech)).toBe(1)
    expect(received.at(-1)).toEqual({ type: 'agent-speech', data: speech })
    const late = await watch()
    expect(JSON.stringify(late.received)).not.toContain(speech.text)
  })

  test('a state reported late does not replace a newer one', async () => {
    hub.reportAgentPresence(SESSION, 'joined')
    hub.publishAgentState(SESSION, { state: 'speaking', at: 5 })
    hub.publishAgentState(SESSION, { state: 'thinking', at: 4 })
    const { received } = await watch()
    expect(received[0]?.data).toMatchObject({ agentState: { state: 'speaking', at: 5 } })
  })

  test('events published while the snapshot loads come after it, once and in order', async () => {
    const loading = Promise.withResolvers<SessionRecord>()
    const watching = watch(SESSION, () => loading.promise)
    hub.reportAgentPresence(SESSION, 'joined')
    hub.publishAgentState(SESSION, { state: 'thinking', at: 1 })
    hub.publishAgentState(SESSION, { state: 'speaking', at: 2 })
    loading.resolve(open)
    const { received } = await watching
    hub.publishAgentState(SESSION, { state: 'idle', at: 3 })

    expect(typesOf(received)).toEqual([
      'snapshot',
      'agent-presence',
      'agent-state',
      'agent-state',
      'agent-state',
    ])
    expect(received[0]?.data).toMatchObject({ agentPresent: false, agentState: null })
    const states = received.flatMap((e) => (e.type === 'agent-state' ? [e.data.state] : []))
    expect(states).toEqual(['thinking', 'speaking', 'idle'])
  })

  test('only the first student to join is announced, whatever the snapshot already said', async () => {
    const joinedAt = new Date('2026-12-25T12:00:00Z')
    const empty = await watch()
    const joined = await watch(SESSION, async () => ({
      ...open,
      studentJoinedAt: joinedAt.toISOString(),
    }))
    hub.publishStudentJoined(SESSION, joinedAt)
    hub.publishStudentJoined(SESSION, new Date())
    expect(empty.received.slice(1)).toEqual([
      { type: 'student-joined', data: { joinedAt: joinedAt.toISOString() } },
    ])
    expect(typesOf(joined.received)).toEqual(['snapshot'])
  })

  test('heartbeats keep MoniBot present and are not announced', async () => {
    const { received } = await watch()
    hub.reportAgentPresence(SESSION, 'joined')
    for (let beat = 0; beat < 5; beat++) {
      jest.advanceTimersByTime(PRESENCE_TTL_MS - 1)
      hub.reportAgentPresence(SESSION, 'heartbeat')
    }
    expect(received.slice(1)).toEqual([{ type: 'agent-presence', data: { present: true } }])
  })

  test('without reports, presence expires and is announced; a later heartbeat restores it', async () => {
    hub.reportAgentPresence(SESSION, 'joined')
    hub.publishAgentState(SESSION, { state: 'speaking', at: 1 })
    const { received } = await watch()
    jest.advanceTimersByTime(PRESENCE_TTL_MS)
    const late = await watch()
    expect(late.received[0]?.data).toMatchObject({ agentPresent: false, agentState: null })
    hub.reportAgentPresence(SESSION, 'heartbeat')
    expect(received.slice(1)).toEqual([
      { type: 'agent-presence', data: { present: false } },
      { type: 'agent-presence', data: { present: true } },
    ])
  })

  test('leaving is announced once and does not expire again', async () => {
    const { received } = await watch()
    hub.reportAgentPresence(SESSION, 'joined')
    hub.reportAgentPresence(SESSION, 'left')
    hub.reportAgentPresence(SESSION, 'left')
    jest.advanceTimersByTime(PRESENCE_TTL_MS)
    expect(typesOf(received)).toEqual(['snapshot', 'agent-presence', 'agent-presence'])
  })

  test('ending the session is the last event of every subscriber', async () => {
    const watchers = [await watch(), await watch()]
    hub.publishEnded(SESSION)
    hub.publishAgentState(SESSION, { state: 'idle', at: 1 })
    for (const { received } of watchers) expect(typesOf(received)).toEqual(['snapshot', 'ended'])
  })

  test('ending while the snapshot loads is told once, whichever status it read', async () => {
    for (const [status, expected] of [
      ['active', ['snapshot', 'ended']],
      ['ended', ['snapshot']],
    ] as const) {
      const loading = Promise.withResolvers<SessionRecord>()
      const watching = watch(SESSION, () => loading.promise)
      hub.publishEnded(SESSION)
      loading.resolve({ ...open, status })
      expect(typesOf((await watching).received)).toEqual([...expected])
    }
  })

  test('a session never receives the events of another', async () => {
    const { received } = await watch('session-b')
    hub.reportAgentPresence(SESSION, 'joined')
    hub.publishAgentState(SESSION, { state: 'thinking', at: 1 })
    hub.publishStudentJoined(SESSION, new Date())
    hub.publishEnded(SESSION)
    expect(typesOf(received)).toEqual(['snapshot'])
  })

  test('a subscriber that throws or leaves does not affect the others', async () => {
    const leaving = await watch()
    await hub.watch(
      SESSION,
      async () => open,
      (event) => {
        if (event.type !== 'snapshot') throw new Error('broken stream')
      }
    )
    const staying = await watch()
    leaving.stop()
    leaving.stop()
    hub.publishAgentState(SESSION, { state: 'thinking', at: 1 })
    expect(typesOf(leaving.received)).toEqual(['snapshot'])
    expect(typesOf(staying.received)).toEqual(['snapshot', 'agent-state'])
  })

  test('nothing is kept of a session nobody watches once MoniBot is gone or it ended', async () => {
    const { stop } = await watch()
    stop()
    hub.reportAgentPresence(SESSION, 'joined')
    hub.publishEnded(SESSION)
    // What the worker still reports while it shuts down.
    hub.publishAgentState(SESSION, { state: 'idle', at: 1 })
    hub.reportAgentPresence(SESSION, 'left')
    expect(hub.size).toBe(0)
    hub.reportAgentPresence(SESSION, 'heartbeat')
    jest.advanceTimersByTime(PRESENCE_TTL_MS)
    expect(hub.size).toBe(0)
  })

  test('a snapshot that fails to load leaves no subscriber behind', async () => {
    const failing = watch(SESSION, async () => {
      throw new Error('database down')
    })
    await expect(failing).rejects.toThrow('database down')
    expect(hub.size).toBe(0)
  })

  test('a page is only waiting for MoniBot while it is connected', async () => {
    expect(hub.isWatched(SESSION)).toBe(false)
    const [first, second] = [await watch(), await watch()]
    first.stop()
    expect(hub.isWatched(SESSION)).toBe(true)
    second.stop()
    expect(hub.isWatched(SESSION)).toBe(false)
  })

  test('a silent MoniBot stops counting as present, even with nobody watching', () => {
    hub.reportAgentPresence(SESSION, 'joined')
    expect(hub.isAgentPresent(SESSION)).toBe(true)
    jest.advanceTimersByTime(PRESENCE_TTL_MS)
    expect(hub.isAgentPresent(SESSION)).toBe(false)
  })

  test('the arrival of a MoniBot who left is still known, and a heartbeat is not one', async () => {
    await watch()
    expect(hub.agentJoinedAt(SESSION)).toBeUndefined()
    hub.reportAgentPresence(SESSION, 'joined')
    const joinedAt = Date.now()
    jest.advanceTimersByTime(5_000)
    hub.reportAgentPresence(SESSION, 'heartbeat')
    hub.reportAgentPresence(SESSION, 'left')
    expect(hub.agentJoinedAt(SESSION)).toBe(joinedAt)
  })
})
