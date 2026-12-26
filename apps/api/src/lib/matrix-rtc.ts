import { createHash } from 'node:crypto'
import {
  AGENT_MATRIX_DEVICE_ID,
  type LivekitFocus,
  livekitFocusSchema,
  type MatrixCallMemberEvent,
  type MatrixStateEvent,
} from '@monibot/types'
import { z } from 'zod'

const CALL_MEMBER_EVENT_TYPES = new Set(['m.call.member', 'org.matrix.msc3401.call.member'])

/** Membership of a `matrix_2_0` member (MSC4143), sent as a sticky event (MSC4354). */
export const RTC_MEMBER_EVENT_TYPE = 'm.rtc.member'

/** The slot of a room's one call; matrix-js-sdk writes `ROOM` where MSC4196 has `room`. */
export const CALL_SLOT_ID = 'm.call#ROOM'
const RTC_SLOT_EVENT_TYPE = 'org.matrix.msc4143.rtc.slot'

/**
 * How long the homeserver keeps showing a membership to whoever enters the room (the maximum of
 * MSC4354). A leave must last as long as the join it replaces: the one that expires last wins.
 */
export const MEMBERSHIP_STICKY_MS = 60 * 60 * 1000

/** Age at which the agent's membership is sent again; half its life leaves room for failed attempts. */
const MEMBERSHIP_RENEWAL_MS = MEMBERSHIP_STICKY_MS / 2

/**
 * Whether new call rooms are encrypted, which gives each participant their own media key. Off until
 * the page and the worker can take part in such a call; a session keeps what it was created with.
 */
export const ENCRYPT_NEW_CALL_ROOMS: boolean = false

/**
 * The account MoniBot takes part in encrypted calls with (`@monibot-chamada`). Reading the room
 * needs `/sync`, which Synapse refuses to the appservice's own `sender_localpart` user.
 */
export function callAccountUserId(botUserId: string): string {
  return botUserId.replace(':', '-chamada:')
}

/** Whether `userId` is one of MoniBot's own accounts, never a student's. */
export function isAgentAccount(userId: string, botUserId: string): boolean {
  return userId === botUserId || userId === callAccountUserId(botUserId)
}

/** MatrixRTC `membershipID` of the agent, in the format Element Call uses for its own members. */
export function agentMembershipId(botUserId: string): string {
  return `${botUserId}:${AGENT_MATRIX_DEVICE_ID}`
}

/**
 * LiveKit identity (MSC4195) of a call member. Element Call and lk-jwt-service derive the same value
 * from the membership.
 */
export function hashedLivekitIdentity(userId: string, membershipId: string): string {
  return createHash('sha256')
    .update(JSON.stringify([userId, membershipId]))
    .digest('base64')
    .replace(/=+$/, '')
}

/** LiveKit identity the agent joins with: Element Call hides a participant with any other. */
export function agentLivekitIdentity(botUserId: string): string {
  return hashedLivekitIdentity(botUserId, agentMembershipId(botUserId))
}

/** State key of a device's MatrixRTC membership, as Element Call writes it (`_@user_DEVICE_m.call`). */
export function callMembershipStateKey(userId: string, deviceId: string): string {
  return `_${userId}_${deviceId}_m.call`
}

/**
 * `m.rtc.member` content announcing the agent in the call, shaped like the ones Element Call
 * publishes for its users so it renders the agent's LiveKit participant as a member. Element Call
 * reads it in both of its modes.
 */
export function agentMembership(botUserId: string, focus: LivekitFocus) {
  const id = agentMembershipId(botUserId)
  return {
    slot_id: CALL_SLOT_ID,
    application: { type: 'm.call', intent: 'audio' },
    member: {
      id,
      membership: 'join',
      user_id: botUserId,
      device_id: AGENT_MATRIX_DEVICE_ID,
    },
    transports: { published: [focus], can_subscribe: [focus.type] },
    msc4354_sticky_key: id,
  }
}

/** `m.rtc.member` content that ends the agent's membership. */
export function agentLeave(botUserId: string) {
  const id = agentMembershipId(botUserId)
  return {
    slot_id: CALL_SLOT_ID,
    member: { id, membership: 'leave' },
    msc4354_sticky_key: id,
  }
}

/** Whether a membership published at `publishedAt` must be sent again before it expires. */
export function isMembershipRenewalDue(publishedAt: number, now: number): boolean {
  return now - publishedAt >= MEMBERSHIP_RENEWAL_MS
}

/** First LiveKit focus of a list of them (`foci_preferred`, or the transports of MSC4143). */
export function livekitFocusOf(foci: unknown): LivekitFocus | undefined {
  if (!Array.isArray(foci)) return undefined
  for (const focus of foci) {
    const parsed = livekitFocusSchema.safeParse(focus)
    if (parsed.success) return parsed.data
  }
  return undefined
}

/**
 * LiveKit focus advertised by a current call member other than MoniBot, so the agent's membership
 * points at the same SFU transport the members use.
 */
export function callFocusFromRoomState(
  state: MatrixStateEvent[],
  botUserId: string
): LivekitFocus | undefined {
  for (const event of state) {
    if (!CALL_MEMBER_EVENT_TYPES.has(event.type)) continue
    if (isAgentAccount(event.sender, botUserId)) continue
    const focus = livekitFocusOf(event.content.foci_preferred)
    if (focus) return focus
  }
  return undefined
}

/**
 * LiveKit identity a MatrixRTC member connects with, from its `membershipID` (or `<user id>:<device
 * id>` in memberships without one). Undefined when the membership names neither.
 */
export function livekitIdentityOf(event: MatrixCallMemberEvent): string | undefined {
  const { membershipID, device_id: deviceId } = event.content
  const membershipId = membershipID || (deviceId ? `${event.sender}:${deviceId}` : undefined)
  return membershipId && hashedLivekitIdentity(event.sender, membershipId)
}

/**
 * Oldest a membership may be on arrival and still describe a join happening now. Synapse delivers
 * within a second; older events are retries of a transaction it could not deliver earlier.
 */
export const LIVE_MEMBERSHIP_MAX_AGE_MS = 30_000

/** Whether a membership sent at `originServerTs` reaches the API as a delayed retry. */
export function isReplayedMembership(originServerTs: number, now: number): boolean {
  return now - originServerTs > LIVE_MEMBERSHIP_MAX_AGE_MS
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
  encrypted: boolean
}

/**
 * `POST /createRoom` body for a tutoring session's call room: invite-only, members may publish
 * their MatrixRTC membership in either format (state events default to power 50 otherwise), only
 * the bot opens or closes the call's slot, and students see nothing from before they joined. In an
 * encrypted room, Element Call uses one media key per participant, which the slot announces.
 */
export function callRoomCreation({ name, botUserId, encrypted }: CallRoomCreationInput) {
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
          // MSC4143 allows `encryption` here only in encrypted rooms.
          ...(encrypted && { encryption: { type: 'org.matrix.msc4143.per_member' } }),
        },
      },
      ...(encrypted
        ? [
            {
              type: 'm.room.encryption',
              state_key: '',
              content: { algorithm: 'm.megolm.v1.aes-sha2' },
            },
          ]
        : []),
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
 * Device a student joins a session's call from. Fixed per session: the LiveKit identity is
 * `<user>:<device>`, and the agent's voice session stays linked to the identity it first heard,
 * so a new device on every page load would leave MoniBot in the call but deaf to the student.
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

export interface DelayedEventSummary {
  delay_id: string
  room_id: string
  type: string
  content: Record<string, unknown>
}

/**
 * Scheduled leaves of the agent's membership in `roomId`. The API forgets its delay ids when it
 * restarts, but the homeserver still holds them; an old one firing after a re-publish would remove
 * the agent.
 */
export function pendingAgentLeaves(
  delayed: DelayedEventSummary[],
  roomId: string,
  botUserId: string
): string[] {
  const stickyKey = agentMembershipId(botUserId)
  return delayed
    .filter(
      (event) =>
        event.room_id === roomId &&
        event.type === RTC_MEMBER_EVENT_TYPE &&
        event.content.msc4354_sticky_key === stickyKey
    )
    .map((event) => event.delay_id)
}
