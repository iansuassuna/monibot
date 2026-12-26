import { describe, expect, test } from 'bun:test'
import type { LivekitFocus } from '@monibot/types'
import {
  CALL_SLOT_ID,
  callAccountUserId,
  callRoomCreation,
  isAgentAccount,
  isSessionDevice,
  livekitFocusOf,
  livekitRoomOf,
  membersToRemove,
  pollUntil,
  roomCreatedBy,
  sessionDeviceId,
  sessionDeviceName,
  studentMatrixLocalpart,
} from './matrix-rtc'

describe('pollUntil', () => {
  test('returns immediately when the first probe finds a value', async () => {
    const start = performance.now()
    const value = await pollUntil(async () => 'room-a', { timeoutMs: 1000, intervalMs: 200 })
    expect(value).toBe('room-a')
    expect(performance.now() - start).toBeLessThan(100)
  })

  test('keeps probing until a later attempt finds the value', async () => {
    let attempts = 0
    const value = await pollUntil(
      async () => {
        attempts++
        return attempts >= 3 ? 'room-b' : undefined
      },
      { timeoutMs: 1000, intervalMs: 10 }
    )
    expect(value).toBe('room-b')
    expect(attempts).toBe(3)
  })

  test('gives up after the timeout and returns undefined without overshooting much', async () => {
    const start = performance.now()
    const value = await pollUntil(async () => undefined, { timeoutMs: 120, intervalMs: 25 })
    const elapsed = performance.now() - start
    expect(value).toBeUndefined()
    expect(elapsed).toBeGreaterThanOrEqual(100)
    expect(elapsed).toBeLessThan(300)
  })

  test('propagates probe failures so an unreachable upstream is not mistaken for "not found"', async () => {
    await expect(
      pollUntil(
        async () => {
          throw new Error('LiveKit down')
        },
        { timeoutMs: 1000, intervalMs: 10 }
      )
    ).rejects.toThrow('LiveKit down')
  })
})

const BOT = '@monibot:localhost'
const FOCUS: LivekitFocus = { type: 'livekit', url: 'ws://127.0.0.1:7880' }

describe('livekitFocusOf', () => {
  test('accepts both type names', () => {
    expect(livekitFocusOf([FOCUS])).toEqual(FOCUS)
    expect(livekitFocusOf([{ type: 'm.livekit', url: 'ws://sfu' }])?.url).toBe('ws://sfu')
  })

  test('rejects a LiveKit focus with no address: the agent could not copy it', () => {
    expect(livekitFocusOf([{ type: 'livekit' }])).toBeUndefined()
    expect(
      livekitFocusOf([{ type: 'livekit', livekit_service_url: 'http://127.0.0.1:8080' }])
    ).toBeUndefined()
    expect(livekitFocusOf([{ type: 'livekit', url: '' }])).toBeUndefined()
  })

  test('survives a malformed list from the homeserver', () => {
    expect(livekitFocusOf('livekit')).toBeUndefined()
    expect(livekitFocusOf([null, 3, FOCUS])).toEqual(FOCUS)
  })
})

describe('callRoomCreation', () => {
  const request = callRoomCreation({ name: 'Monitoria — Laços', botUserId: BOT })
  const initialState = (type: string) =>
    request.initial_state.find((event) => event.type === type)?.content

  test('lets every member publish a call membership (Element Call needs it to join)', () => {
    const events = request.power_level_content_override.events
    expect(events['org.matrix.msc3401.call.member']).toBe(0)
    expect(events['m.call.member']).toBe(0)
    expect(events['m.rtc.member']).toBe(0)
  })

  test('only the bot may change the call slot', () => {
    const slot = request.initial_state.find(({ type }) => type === 'org.matrix.msc4143.rtc.slot')
    expect(slot?.state_key).toBe(CALL_SLOT_ID)
    const { events, users } = request.power_level_content_override
    expect(events['org.matrix.msc4143.rtc.slot']).toBe(users[BOT] ?? 0)
  })

  test('keeps the room closed to anyone the API did not invite', () => {
    expect(request.preset).toBe('private_chat')
    expect(initialState('m.room.join_rules')).toEqual({ join_rule: 'invite' })
    expect(initialState('m.room.guest_access')).toEqual({ guest_access: 'forbidden' })
  })

  test('shows a student nothing from before they joined', () => {
    expect(initialState('m.room.history_visibility')).toEqual({ history_visibility: 'joined' })
  })

  test('pins room version 11, whose power levels Element Call accepts', () => {
    expect(request.room_version).toBe('11')
  })

  test('keeps the bot as the only administrator', () => {
    expect(request.power_level_content_override.users).toEqual({ [BOT]: 100 })
  })

  test('an encrypted room and its slot agree, or Element Call and MoniBot pick different keys', () => {
    expect(initialState('m.room.encryption')).toEqual({ algorithm: 'm.megolm.v1.aes-sha2' })
    expect(initialState('org.matrix.msc4143.rtc.slot')).toEqual({
      status: 'open',
      application: { type: 'm.call' },
      encryption: { type: 'org.matrix.msc4143.per_member' },
    })
  })
})

describe('isAgentAccount', () => {
  test('knows both accounts of MoniBot, whatever its name and server', () => {
    for (const bot of ['@monibot:localhost', '@tutor:matrix.example.org:8448']) {
      expect(isAgentAccount(bot, bot)).toBe(true)
      expect(isAgentAccount(callAccountUserId(bot), bot)).toBe(true)
    }
    expect(callAccountUserId('@tutor:example.org:8448')).toBe('@tutor-chamada:example.org:8448')
  })

  test('takes neither a student nor the same name on another server for MoniBot', () => {
    expect(isAgentAccount('@aluno-0123:localhost', '@monibot:localhost')).toBe(false)
    expect(isAgentAccount('@monibot-chamada:example.org', '@monibot:localhost')).toBe(false)
  })
})

describe('roomCreatedBy', () => {
  const create = (sender: string) => ({
    type: 'm.room.create',
    sender,
    state_key: '',
    content: { room_version: '11' },
  })

  test('recognizes a room the bot created', () => {
    expect(roomCreatedBy([create(BOT)], BOT)).toBe(true)
  })

  test('never claims a call room a researcher linked from elsewhere', () => {
    expect(roomCreatedBy([create('@pesquisadora:localhost')], BOT)).toBe(false)
  })

  test('is false when the create event is missing from the state', () => {
    expect(roomCreatedBy([], BOT)).toBe(false)
  })
})

describe('membersToRemove', () => {
  const membership = (userId: string, value: string) => ({
    type: 'm.room.member',
    sender: userId,
    state_key: userId,
    content: { membership: value },
  })

  test('removes joined members and rescinds pending invites, never the bot itself', () => {
    const state = [
      membership(BOT, 'join'),
      membership('@aluno-a:localhost', 'join'),
      membership('@aluno-b:localhost', 'invite'),
      membership('@aluno-c:localhost', 'leave'),
      membership('@aluno-d:localhost', 'ban'),
    ]
    expect(membersToRemove(state, BOT)).toEqual(['@aluno-a:localhost', '@aluno-b:localhost'])
  })
})

describe('studentMatrixLocalpart', () => {
  const NAMESPACE = /^aluno-[a-z0-9-]+$/

  test('stays inside the appservice namespace whatever the web user id looks like', () => {
    for (const id of ['AbC123xyz', 'u_9f8E-7d6C', 'ÇÃO dados']) {
      expect(studentMatrixLocalpart(id)).toMatch(NAMESPACE)
    }
  })

  test('is stable, so a student keeps the same Matrix account across sessions', () => {
    expect(studentMatrixLocalpart('AbC123xyz')).toBe(studentMatrixLocalpart('AbC123xyz'))
  })

  test('tells apart ids that differ only in letter case', () => {
    expect(studentMatrixLocalpart('abc')).not.toBe(studentMatrixLocalpart('ABC'))
  })

  test('does not reveal the web user id', () => {
    expect(studentMatrixLocalpart('AbC123xyz').toLowerCase()).not.toContain('abc123xyz')
  })
})

describe('session devices', () => {
  const SESSION = 'c87563d8-0f38-461c-bc66-25335a0dc781'
  const OTHER = '0ebf6030-9571-492d-95de-74482e78087c'

  test('a device issued for a session is recognized for that session only', () => {
    const name = sessionDeviceName(SESSION)
    expect(isSessionDevice(name, SESSION)).toBe(true)
    expect(isSessionDevice(name, OTHER)).toBe(false)
  })

  test('devices without a name or from other clients are never revoked', () => {
    expect(isSessionDevice(undefined, SESSION)).toBe(false)
    expect(isSessionDevice('Element Web (Firefox)', SESSION)).toBe(false)
  })
})

describe('sessionDeviceId', () => {
  const SESSION = 'c87563d8-0f38-461c-bc66-25335a0dc781'

  test('never changes for a session, so all of its device ids start alike', () => {
    expect(sessionDeviceId(SESSION)).toBe(sessionDeviceId(SESSION))
  })

  test('differs between sessions', () => {
    expect(sessionDeviceId(SESSION)).not.toBe(
      sessionDeviceId('0ebf6030-9571-492d-95de-74482e78087c')
    )
  })

  test('looks like a Matrix device id (uppercase letters and digits)', () => {
    expect(sessionDeviceId(SESSION)).toMatch(/^[A-Z0-9]{12}$/)
  })
})

describe('livekitRoomOf', () => {
  const token = (claims: unknown) =>
    `header.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`

  test('reads the room, whose name may carry characters base64 writes differently', () => {
    expect(livekitRoomOf(token({ video: { room: 'Çalé+/sala?', roomJoin: true } }))).toBe(
      'Çalé+/sala?'
    )
  })

  test('an answer that is no token, or admits to no room, yields nothing instead of a wrong room', () => {
    for (const jwt of ['', 'not-a-token', 'a.b.c', token({}), token({ video: { room: '' } })]) {
      expect(livekitRoomOf(jwt)).toBeUndefined()
    }
  })
})
