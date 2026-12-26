import { describe, expect, test } from 'bun:test'
import { EventEmitter } from 'node:events'
import { ConnectionState, KeyProvider, type Room, RoomEvent } from '@livekit/rtc-node'
import { applyMediaKeys } from './media-keys'

const BOT = 'monibot'
const STUDENT = 'aluno'

const keyOf = (name: string) => new TextEncoder().encode(name)

/**
 * Stands for LiveKit's native library, with the traits that make keys easy to get wrong: data is
 * encrypted with the index of the last key set, whoever's it is; each track keeps its own index,
 * starting at 0; and a key whose index does not fit the ring takes the place of another.
 */
function createCall({ connected = true } = {}) {
  const ring = new Map<string, string>()
  const tracks = new Map<string, { participantIdentity: string; keyIndex: number }>()
  let latestIndex = 0
  const keyProvider = {
    setKey(identity: string, key: Uint8Array, index: number) {
      if (key.length === 0) throw new Error('refused')
      ring.set(`${identity}/${index % 255}`, new TextDecoder().decode(key))
      latestIndex = index
    },
  }
  const e2eeManager = {
    keyProvider,
    frameCryptors: () =>
      [...tracks.values()].map((track) => ({
        ...track,
        setKeyIndex(index: number) {
          track.keyIndex = index
        },
      })),
  }
  const room = Object.assign(new EventEmitter(), {
    e2eeManager: undefined as typeof e2eeManager | undefined,
  })
  const connect = () => {
    room.e2eeManager = e2eeManager
    room.emit(RoomEvent.ConnectionStateChanged, ConnectionState.CONN_CONNECTED)
  }
  if (connected) connect()
  const receive = applyMediaKeys(room as unknown as Room, BOT)
  return {
    connect,
    receive: (participantIdentity: string, index: number, key: string) =>
      receive({ participantIdentity, index, key: keyOf(key) }),
    addTrack(sid: string, participantIdentity = BOT) {
      tracks.set(sid, { participantIdentity, keyIndex: 0 })
      if (participantIdentity === BOT) room.emit(RoomEvent.LocalTrackPublished)
    },
    republish(previousSid: string, sid: string) {
      tracks.delete(previousSid)
      tracks.set(sid, { participantIdentity: BOT, keyIndex: 0 })
      room.emit(RoomEvent.LocalTrackRepublished)
    },
    trackIndex: (sid: string) => tracks.get(sid)?.keyIndex,
    trackKey: (sid: string) => {
      const track = tracks.get(sid)
      return track && ring.get(`${track.participantIdentity}/${track.keyIndex}`)
    },
    dataKey: () => ring.get(`${BOT}/${latestIndex}`),
    keyFrom: (identity: string, index: number) => ring.get(`${identity}/${index}`),
  }
}

describe('applyMediaKeys', () => {
  test("the student's key does not take over the encryption of our data", () => {
    const call = createCall()
    call.receive(BOT, 0, 'bot-0')
    call.receive(STUDENT, 5, 'aluno-5')
    expect(call.dataKey()).toBe('bot-0')
    expect(call.keyFrom(STUDENT, 5)).toBe('aluno-5')
  })

  test('data does not go back to a replaced key that whoever left still has', () => {
    const call = createCall()
    call.receive(BOT, 0, 'bot-0')
    call.receive(BOT, 1, 'bot-1')
    call.receive(STUDENT, 0, 'aluno-0')
    expect(call.dataKey()).toBe('bot-1')
  })

  test('a key change reaches every track of ours, and none of the others', () => {
    const call = createCall()
    call.addTrack('voz')
    call.addTrack('avatar')
    call.addTrack('microfone', STUDENT)
    call.receive(BOT, 0, 'bot-0')
    call.receive(BOT, 1, 'bot-1')
    expect([call.trackKey('voz'), call.trackKey('avatar')]).toEqual(['bot-1', 'bot-1'])
    expect(call.trackIndex('microfone')).toBe(0)
  })

  test('a track published, or published again by a reconnection, after a change uses the new key', () => {
    const call = createCall()
    call.receive(BOT, 0, 'bot-0')
    call.receive(BOT, 1, 'bot-1')
    call.addTrack('avatar')
    expect(call.trackKey('avatar')).toBe('bot-1')
    call.republish('avatar', 'avatar-2')
    expect(call.trackKey('avatar-2')).toBe('bot-1')
  })

  test('keys received before the connection are applied once it is up', () => {
    const call = createCall({ connected: false })
    call.receive(BOT, 0, 'bot-0')
    call.receive(STUDENT, 0, 'aluno-0')
    call.receive(BOT, 1, 'bot-1')
    call.receive(STUDENT, 3, 'aluno-3')
    call.connect()
    call.addTrack('voz')
    expect(call.dataKey()).toBe('bot-1')
    expect(call.trackKey('voz')).toBe('bot-1')
    expect(call.keyFrom(STUDENT, 0)).toBe('aluno-0')
    expect(call.keyFrom(STUDENT, 3)).toBe('aluno-3')
  })

  test('an older key of ours, late or repeated, does not replace the current one', () => {
    const call = createCall()
    call.addTrack('voz')
    call.receive(BOT, 2, 'bot-2')
    call.receive(BOT, 1, 'bot-1')
    expect(call.trackKey('voz')).toBe('bot-2')
    expect(call.dataKey()).toBe('bot-2')
    call.receive(BOT, 2, 'bot-2')
    expect(call.trackKey('voz')).toBe('bot-2')
  })

  test('index 0 after the last one is the next key, not an old one', () => {
    const call = createCall()
    call.addTrack('voz')
    call.receive(BOT, 254, 'bot-254')
    call.receive(BOT, 0, 'bot-256')
    call.receive(BOT, 254, 'bot-254')
    expect(call.trackKey('voz')).toBe('bot-256')
    expect(call.dataKey()).toBe('bot-256')
  })

  test('index 255, which would abort the process, is never used, and erases no other key', () => {
    const call = createCall()
    call.addTrack('voz')
    call.receive(STUDENT, 0, 'aluno-0')
    call.receive(STUDENT, 255, 'aluno-255')
    expect(call.keyFrom(STUDENT, 0)).toBe('aluno-0')
    call.receive(BOT, 254, 'bot-254')
    call.receive(BOT, 255, 'bot-255')
    expect(call.trackKey('voz')).toBe('bot-254')
    expect(call.dataKey()).toBe('bot-254')
    call.receive(BOT, 0, 'bot-256')
    expect(call.trackKey('voz')).toBe('bot-256')
  })

  test("the student's keys out of order are all kept: each frame says which one it uses", () => {
    const call = createCall()
    call.receive(STUDENT, 1, 'aluno-1')
    call.receive(STUDENT, 0, 'aluno-0')
    expect(call.keyFrom(STUDENT, 1)).toBe('aluno-1')
    expect(call.keyFrom(STUDENT, 0)).toBe('aluno-0')
  })

  test('a refused key neither breaks the caller nor takes the place of ours', () => {
    const call = createCall({ connected: false })
    call.receive(BOT, 0, 'bot-0')
    call.receive(BOT, 1, '')
    call.receive(STUDENT, 0, '')
    call.receive(STUDENT, 1, 'aluno-1')
    call.connect()
    call.addTrack('voz')
    expect(call.keyFrom(STUDENT, 1)).toBe('aluno-1')
    expect(call.trackKey('voz')).toBe('bot-0')
    expect(call.dataKey()).toBe('bot-0')
  })
})

test('the patched SDK sends the key to the native library', () => {
  const provider = new KeyProvider(0n, {})
  // Without patches/@livekit%2Frtc-node@1.1.0.patch the request is refused before leaving
  // JavaScript; with it, what is refused is the room, which does not exist here.
  expect(() => provider.setKey(BOT, keyOf('bot-0'), 0)).toThrow(/handle/i)
})
