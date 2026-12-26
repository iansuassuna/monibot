import { describe, expect, test } from 'bun:test'
import {
  type LivekitFocus,
  type MatrixCallMemberEvent,
  matrixMembershipEventSchema,
} from '@monibot/types'
import {
  agentLeave,
  agentLivekitIdentity,
  agentMembership,
  agentMembershipId,
  callAccountUserId,
  callFocusFromRoomState,
  callMembershipStateKey,
  callRoomCreation,
  hashedLivekitIdentity,
  isAgentAccount,
  isMembershipRenewalDue,
  isReplayedMembership,
  isSessionDevice,
  LIVE_MEMBERSHIP_MAX_AGE_MS,
  livekitFocusOf,
  livekitIdentityOf,
  livekitRoomOf,
  MEMBERSHIP_STICKY_MS,
  membersToRemove,
  pendingAgentLeaves,
  pollUntil,
  roomCreatedBy,
  sessionDeviceId,
  sessionDeviceName,
  studentMatrixLocalpart,
} from './matrix-rtc'

const event = (
  content: MatrixCallMemberEvent['content'],
  sender = '@aluno:localhost'
): MatrixCallMemberEvent => ({
  type: 'org.matrix.msc3401.call.member',
  room_id: '!room:localhost',
  sender,
  state_key: `_${sender}_DEVICE_m.call`,
  origin_server_ts: 0,
  content,
})

// Computed with matrix-js-sdk's computeRtcIdentityRaw, not with this code.
const STUDENT_HASH = 'TaSZ61lARM0mbp4ALEINoCaCrCs5lnZHEeSP0WOLtjU'
const BOT_HASH = 'Rry1ojzjgj/S5+9QXcMuKUa490PBL2DaaFfBad0noKU'

describe('hashedLivekitIdentity', () => {
  test('matches Element Call byte for byte, or the student is never found in LiveKit', () => {
    expect(hashedLivekitIdentity('@aluno:localhost', '@aluno:localhost:DEVICE')).toBe(STUDENT_HASH)
    expect(hashedLivekitIdentity('@monibot:localhost', '@monibot:localhost:MONIBOT')).toBe(BOT_HASH)
  })
})

describe('livekitIdentityOf', () => {
  test('hashes the published membershipID, even if it differs from sender:device', () => {
    const other = '@aluno:localhost:OTHER'
    expect(livekitIdentityOf(event({ device_id: 'DEVICE', membershipID: other }))).toBe(
      hashedLivekitIdentity('@aluno:localhost', other)
    )
  })

  test('falls back to sender:device_id without a membershipID, or with an empty one', () => {
    expect(livekitIdentityOf(event({ device_id: 'DEVICE' }))).toBe(STUDENT_HASH)
    expect(livekitIdentityOf(event({ device_id: 'DEVICE', membershipID: '' }))).toBe(STUDENT_HASH)
  })

  test('is undefined when no identity can be derived, instead of guessing', () => {
    expect(livekitIdentityOf(event({ application: 'm.call' }))).toBeUndefined()
    expect(livekitIdentityOf(event({}))).toBeUndefined()
  })
})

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

describe('agentLivekitIdentity', () => {
  test('is the hash Element Call expects, or it hides the agent', () => {
    expect(agentLivekitIdentity(BOT)).toBe(BOT_HASH)
  })
})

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

  test('survives a malformed foci_preferred from another client', () => {
    expect(livekitFocusOf('livekit')).toBeUndefined()
    expect(livekitFocusOf([null, 3, FOCUS])).toEqual(FOCUS)
  })
})

describe('agentMembership', () => {
  const content = agentMembership(BOT, FOCUS)

  test('keeps the plain member id: clients derive the LiveKit identity from it', () => {
    expect(hashedLivekitIdentity(BOT, content.member.id)).toBe(agentLivekitIdentity(BOT))
    expect(agentMembershipId(BOT)).toBe('@monibot:localhost:MONIBOT')
  })

  test('has every field without which Element Call discards the membership', () => {
    expect(content.slot_id.startsWith(`${content.application.type}#`)).toBe(true)
    expect(content.member).toMatchObject({ user_id: BOT, device_id: 'MONIBOT', membership: 'join' })
    expect(content.transports).toEqual({ published: [FOCUS], can_subscribe: ['livekit'] })
  })

  test('its leave carries the same sticky key, or it would not replace the join', () => {
    const leave = agentLeave(BOT)
    expect(leave.msc4354_sticky_key).toBe(content.msc4354_sticky_key)
    expect(leave.member).toEqual({ id: content.member.id, membership: 'leave' })
    expect(leave).not.toHaveProperty('application')
  })
})

describe('isMembershipRenewalDue', () => {
  test('is not due on each heartbeat, which would fill the room with events', () => {
    expect(isMembershipRenewalDue(0, 10_000)).toBe(false)
  })

  test('is due early enough to fail for several minutes before the membership expires', () => {
    expect(isMembershipRenewalDue(0, MEMBERSHIP_STICKY_MS - 10 * 60_000)).toBe(true)
  })
})

describe('matrixMembershipEventSchema', () => {
  const sticky = (content: Record<string, unknown>) => ({
    type: 'm.rtc.member',
    room_id: '!room:localhost',
    sender: '@aluno:localhost',
    origin_server_ts: 0,
    content,
  })
  const join = {
    slot_id: 'm.call#ROOM',
    application: { type: 'm.call', intent: 'video' },
    member: { id: 'uuid', membership: 'join', user_id: '@aluno:localhost', device_id: 'D' },
    transports: { published: [{ type: 'm.livekit', url: 'ws://sfu' }], can_subscribe: [] },
  }

  test('refuses a sticky membership that does not say whether it is a join or a leave', () => {
    const member = { id: 'uuid' }
    expect(matrixMembershipEventSchema.safeParse(sticky({ ...join, member })).success).toBe(false)
  })

  test('refuses one without a member id, which would give a wrong LiveKit identity', () => {
    const member = { membership: 'join' }
    expect(matrixMembershipEventSchema.safeParse(sticky({ ...join, member })).success).toBe(false)
  })

  test('a leave needs nothing but the member id, as Element Call sends it', () => {
    const leave = { slot_id: 'm.call#ROOM', member: { id: 'uuid', membership: 'leave' } }
    expect(matrixMembershipEventSchema.safeParse(sticky(leave)).success).toBe(true)
  })
})

describe('callFocusFromRoomState', () => {
  const member = (sender: string, content: Record<string, unknown>) => ({
    type: 'org.matrix.msc3401.call.member',
    sender,
    state_key: `_${sender}_D_m.call`,
    content,
  })

  test('copies the LiveKit focus a current call member advertises', () => {
    const state = [
      { type: 'm.room.name', sender: '@aluno:localhost', state_key: '', content: { name: 'x' } },
      member('@aluno:localhost', { foci_preferred: [FOCUS] }),
    ]
    expect(callFocusFromRoomState(state, BOT)).toEqual(FOCUS)
  })

  test('ignores the bot’s own membership and members who left (empty content)', () => {
    const state = [
      member(BOT, { foci_preferred: [{ ...FOCUS, url: 'ws://bot' }] }),
      member('@saiu:localhost', {}),
    ]
    expect(callFocusFromRoomState(state, BOT)).toBeUndefined()
  })

  test('skips non-LiveKit foci', () => {
    const state = [member('@aluno:localhost', { foci_preferred: [{ type: 'full_mesh' }, FOCUS] })]
    expect(callFocusFromRoomState(state, BOT)).toEqual(FOCUS)
  })
})

describe('isReplayedMembership', () => {
  const sentAt = 1_700_000_000_000

  test('a membership delivered right away is live', () => {
    expect(isReplayedMembership(sentAt, sentAt + 800)).toBe(false)
  })

  test('a membership the homeserver retried after an API outage is a replay', () => {
    expect(isReplayedMembership(sentAt, sentAt + 8 * 60 * 1000)).toBe(true)
  })

  test('the boundary age still counts as live', () => {
    expect(isReplayedMembership(sentAt, sentAt + LIVE_MEMBERSHIP_MAX_AGE_MS)).toBe(false)
  })

  test('a homeserver clock slightly ahead of the API is not a replay', () => {
    expect(isReplayedMembership(sentAt, sentAt - 2000)).toBe(false)
  })
})

describe('callRoomCreation', () => {
  const room = { name: 'Monitoria — Laços', botUserId: BOT }
  const request = callRoomCreation({ ...room, encrypted: false })
  const initialState = (type: string) =>
    request.initial_state.find((event) => event.type === type)?.content

  test('lets every member publish a call membership (Element Call needs it to join)', () => {
    const events = request.power_level_content_override.events
    expect(events['org.matrix.msc3401.call.member']).toBe(0)
    expect(events['m.call.member']).toBe(0)
    expect(events['m.rtc.member']).toBe(0)
  })

  test('opens the call slot without encryption, and only the bot may change it', () => {
    const slot = request.initial_state.find(({ type }) => type === 'org.matrix.msc4143.rtc.slot')
    expect(slot?.state_key).toBe(agentMembership(BOT, FOCUS).slot_id)
    expect(slot?.content).toEqual({ status: 'open', application: { type: 'm.call' } })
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

  test('an unencrypted room says nothing of encryption: Element Call would drop the shared key', () => {
    expect(JSON.stringify(request)).not.toContain('encryption')
  })

  test('an encrypted room and its slot agree, or Element Call and MoniBot pick different keys', () => {
    const { initial_state } = callRoomCreation({ ...room, encrypted: true })
    const content = (type: string) => initial_state.find((event) => event.type === type)?.content
    expect(content('m.room.encryption')).toEqual({ algorithm: 'm.megolm.v1.aes-sha2' })
    expect(content('org.matrix.msc4143.rtc.slot')).toEqual({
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

describe('pendingAgentLeaves', () => {
  const ROOM = '!room:localhost'
  const delayed = (id: string, roomId: string, type: string, content: Record<string, unknown>) => ({
    delay_id: id,
    room_id: roomId,
    type,
    content,
  })

  test('finds the agent leaves scheduled before an API restart (lost from memory, still pending)', () => {
    const pending = [
      delayed('a', ROOM, 'm.rtc.member', agentLeave(BOT)),
      delayed('b', ROOM, 'm.rtc.member', agentLeave(BOT)),
    ]
    expect(pendingAgentLeaves(pending, ROOM, BOT)).toEqual(['a', 'b'])
  })

  test('leaves other rooms, other memberships and other event types alone', () => {
    const pending = [
      delayed('other-room', '!outra:localhost', 'm.rtc.member', agentLeave(BOT)),
      delayed('other-member', ROOM, 'm.rtc.member', { msc4354_sticky_key: 'uuid' }),
      delayed('state-format', ROOM, 'org.matrix.msc3401.call.member', {}),
    ]
    expect(pendingAgentLeaves(pending, ROOM, BOT)).toEqual([])
  })
})

describe('callMembershipStateKey', () => {
  test('matches the key Element Call writes, so clearing it removes that device from the call', () => {
    expect(callMembershipStateKey('@aluno-abc:localhost', 'DEVICEID')).toBe(
      '_@aluno-abc:localhost_DEVICEID_m.call'
    )
  })
})

describe('sessionDeviceId', () => {
  const SESSION = 'c87563d8-0f38-461c-bc66-25335a0dc781'

  test('is the same for every page load, so the student keeps one LiveKit identity the agent stays linked to', () => {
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
