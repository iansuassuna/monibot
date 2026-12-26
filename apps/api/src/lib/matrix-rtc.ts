import { createHash } from 'node:crypto'
import { type LivekitFocus, livekitFocusSchema, type MatrixStateEvent } from '@monibot/types'
import { z } from 'zod'

/** Membership of a `matrix_2_0` member (MSC4143), sent as a sticky event (MSC4354). */
const RTC_MEMBER_EVENT_TYPE = 'm.rtc.member'

/** The slot of a room's one call; matrix-js-sdk writes `ROOM` where MSC4196 has `room`. */
export const CALL_SLOT_ID = 'm.call#ROOM'
const RTC_SLOT_EVENT_TYPE = 'org.matrix.msc4143.rtc.slot'

/**
 * The account MoniBot takes part in calls with (`@monibot-chamada`). Reading the room
 * needs `/sync`, which Synapse refuses to the appservice's own `sender_localpart` user.
 */
export function callAccountUserId(botUserId: string): string {
  return botUserId.replace(':', '-chamada:')
}

/** Whether `userId` is one of MoniBot's own accounts, never a student's. */
export function isAgentAccount(userId: string, botUserId: string): boolean {
  return userId === botUserId || userId === callAccountUserId(botUserId)
}

/** First LiveKit focus among the transports a homeserver advertises (MSC4143). */
export function livekitFocusOf(foci: unknown): LivekitFocus | undefined {
  if (!Array.isArray(foci)) return undefined
  for (const focus of foci) {
    const parsed = livekitFocusSchema.safeParse(focus)
    if (parsed.success) return parsed.data
  }
  return undefined
}

const livekitTokenClaimsSchema = z.object({ video: z.object({ room: z.string().min(1) }) })

/** LiveKit room a token of lk-jwt-service admits to; the service alone knows how it names them. */
export function livekitRoomOf(jwt: string): string | undefined {
  try {
    const claims: unknown = JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString())
    return livekitTokenClaimsSchema.safeParse(claims).data?.video.room
  } catch {
    return undefined
  }
}

export interface PollOptions {
  timeoutMs: number
  intervalMs: number
}

/**
 * Calls `probe` until it returns a value or `timeoutMs` elapses (then `undefined`). Errors from
 * `probe` propagate, so an unreachable upstream is never reported as "not found".
 */
export async function pollUntil<T>(
  probe: () => Promise<T | undefined>,
  { timeoutMs, intervalMs }: PollOptions
): Promise<T | undefined> {
  const deadline = performance.now() + timeoutMs
  for (;;) {
    const value = await probe()
    if (value !== undefined) return value
    const remaining = deadline - performance.now()
    if (remaining <= 0) return undefined
    await new Promise((resolve) => setTimeout(resolve, Math.min(intervalMs, remaining)))
  }
}

export interface CallRoomCreationInput {
  name: string
  botUserId: string
}

/**
 * `POST /createRoom` body for a tutoring session's call room: invite-only, members may publish
 * their MatrixRTC membership in either format (state events default to power 50 otherwise), only
 * the bot opens or closes the call's slot, and students see nothing from before they joined. It is
 * encrypted: only then does Element Call use one media key per participant, as the slot announces.
 */
export function callRoomCreation({ name, botUserId }: CallRoomCreationInput) {
  return {
    name,
    preset: 'private_chat',
    // Room v12 rejects the creator in power_levels.users (see docker/synapse/homeserver.yaml).
    room_version: '11',
    power_level_content_override: {
      users: { [botUserId]: 100 },
      events: {
        'org.matrix.msc3401.call.member': 0,
        'm.call.member': 0,
        [RTC_MEMBER_EVENT_TYPE]: 0,
        [RTC_SLOT_EVENT_TYPE]: 100,
      },
    },
    initial_state: [
      { type: 'm.room.join_rules', state_key: '', content: { join_rule: 'invite' } },
      { type: 'm.room.guest_access', state_key: '', content: { guest_access: 'forbidden' } },
      {
        type: 'm.room.history_visibility',
        state_key: '',
        content: { history_visibility: 'joined' },
      },
      {
        type: RTC_SLOT_EVENT_TYPE,
        state_key: CALL_SLOT_ID,
        content: {
          status: 'open',
          application: { type: 'm.call' },
          // MSC4143 allows it only in encrypted rooms.
          encryption: { type: 'org.matrix.msc4143.per_member' },
        },
      },
      {
        type: 'm.room.encryption',
        state_key: '',
        content: { algorithm: 'm.megolm.v1.aes-sha2' },
      },
    ],
  }
}

/** Whether `userId` created the room, i.e. the room is one the API owns and may close. */
export function roomCreatedBy(state: MatrixStateEvent[], userId: string): boolean {
  return state.some((event) => event.type === 'm.room.create' && event.sender === userId)
}

/** Users to remove when a session's room closes: members and pending invites, never the bot. */
export function membersToRemove(state: MatrixStateEvent[], botUserId: string): string[] {
  return state
    .filter(
      (event) =>
        event.type === 'm.room.member' &&
        event.state_key !== botUserId &&
        (event.content.membership === 'join' || event.content.membership === 'invite')
    )
    .map((event) => event.state_key)
}

/**
 * Matrix localpart of a web user's account (`@aluno-…`, the appservice's exclusive namespace).
 * A hash, not the id itself: stable across sessions, lowercase-safe, and it does not expose the
 * web user id to other room members.
 */
export function studentMatrixLocalpart(webUserId: string): string {
  return `aluno-${createHash('sha256').update(webUserId).digest('hex').slice(0, 20)}`
}

/** Full Matrix id of a web user's account, on the homeserver of the agent's own. */
export function studentMatrixUserId(webUserId: string, botUserId: string): string {
  return `@${studentMatrixLocalpart(webUserId)}${botUserId.slice(botUserId.indexOf(':'))}`
}

const SESSION_DEVICE_PREFIX = 'MoniBot · '

/** Display name of the device a student's call credentials are issued on, one per session. */
export function sessionDeviceName(sessionId: string): string {
  return `${SESSION_DEVICE_PREFIX}${sessionId}`
}

/**
 * What the ids of a student's devices in a session start with. In sessions from before the encrypted
 * calls it was the device itself, the same for every page load.
 */
export function sessionDeviceId(sessionId: string): string {
  return `MB${createHash('sha256').update(sessionId).digest('hex').slice(0, 10).toUpperCase()}`
}

/**
 * A device id never used before, for a login that must not inherit an earlier one's encryption
 * keys: whoever holds it keeps them in memory only.
 */
export function newSessionDeviceId(sessionId: string): string {
  return `${sessionDeviceId(sessionId)}${crypto.randomUUID().slice(0, 8).toUpperCase()}`
}

/** Whether a device was issued for this session, so ending it may revoke the device. */
export function isSessionDevice(
  displayName: string | null | undefined,
  sessionId: string
): boolean {
  return displayName === sessionDeviceName(sessionId)
}
