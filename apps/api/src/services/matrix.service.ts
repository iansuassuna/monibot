import type { TutoringSessionRow } from '@monibot/db'
import { createLogger } from '@monibot/logger'
import {
  AGENT_DISPLAY_NAME,
  AGENT_PRESENCE_HEARTBEAT_MS,
  type AgentPresenceResult,
  type AgentPresenceState,
  LIVEKIT_FOCUS_TYPES,
  type LivekitFocus,
  type MatrixCallMemberEvent,
  type MatrixMembershipEvent,
  type MatrixRtcMemberEvent,
  type MatrixWebhookResult,
} from '@monibot/types'
import { env } from '../env'
import {
  agentLeave,
  agentMembership,
  hashedLivekitIdentity,
  isAgentAccount,
  isMembershipRenewalDue,
  isReplayedMembership,
  livekitFocusOf,
  livekitIdentityOf,
  MEMBERSHIP_STICKY_MS,
  pendingAgentLeaves,
  pollUntil,
  RTC_MEMBER_EVENT_TYPE,
} from '../lib/matrix-rtc'
import { studentJoined } from './call.service'
import { findRoomWithParticipant } from './livekit.service'
import {
  ensureDisplayName,
  getLivekitTransport,
  isInRoom,
  joinRoom,
  listDelayedEvents,
  scheduleStickyEvent,
  sendStickyEvent,
  supportsStickyEvents,
  updateDelayedEvent,
} from './matrix-client.service'
import { findSessionsByMatrixRoom, getSessionRow } from './sessions.service'

const logger = createLogger('MatrixService')

/**
 * The homeserver withdraws the agent's membership by itself if the worker stops sending
 * heartbeats (crash, lost network) for this long, so the agent never lingers as a ghost.
 */
const DELAYED_LEAVE_MS = 3 * AGENT_PRESENCE_HEARTBEAT_MS

interface PublishedMembership {
  /** The leave the homeserver sends unless a heartbeat restarts it. */
  delayId: string
  publishedAt: number
}

/** The agent's membership per session. Lost on restart; the next heartbeat re-publishes. */
const publishedMemberships = new Map<string, PublishedMembership>()

/** The presence update in progress per session. */
const presenceUpdates = new Map<string, Promise<void>>()

/**
 * Element Call publishes the membership and connects to LiveKit almost at once, so the member may
 * not be in their room yet when the homeserver delivers the event.
 */
const PARTICIPANT_ROOM_TIMEOUT_MS = 5000
const PARTICIPANT_ROOM_POLL_MS = 250

/**
 * MSC4143: a membership whose content advertises a LiveKit focus (MSC4195) means the sender
 * joined the call; empty content means they left.
 */
function hasJoinedCall({ content }: MatrixCallMemberEvent): boolean {
  const activeType = content.focus_active?.type
  return (
    livekitFocusOf(content.foci_preferred) !== undefined ||
    LIVEKIT_FOCUS_TYPES.some((type) => type === activeType)
  )
}

type CallRoom =
  | { kind: 'found'; roomName: string }
  | { kind: 'unknown' }
  | { kind: 'not_connected' }

/**
 * LiveKit room the member's call runs in: the one where their participant is connected, as
 * lk-jwt-service names it. A focus may carry a `livekit_alias`, but Element Call fills it with the
 * Matrix room id, which is not that name. A replayed membership gets a single lookup: its member
 * has long since connected, or has left.
 */
async function resolveCallRoom(
  event: MatrixMembershipEvent,
  identity: string | undefined
): Promise<CallRoom> {
  if (!identity) return { kind: 'unknown' }
  const replayed = isReplayedMembership(event.origin_server_ts, Date.now())
  const roomName = await pollUntil(() => findRoomWithParticipant(identity), {
    timeoutMs: replayed ? 0 : PARTICIPANT_ROOM_TIMEOUT_MS,
    intervalMs: PARTICIPANT_ROOM_POLL_MS,
  })
  if (roomName) return { kind: 'found', roomName }
  logger.warn('Call member not connected to any LiveKit room', { roomId: event.room_id, replayed })
  return { kind: 'not_connected' }
}

async function findOpenSession(event: MatrixMembershipEvent) {
  const sessions = await findSessionsByMatrixRoom(event.room_id)
  return sessions.find((row) => row.status !== 'ended')
}

const OWN_MEMBERSHIP: MatrixWebhookResult = {
  action: 'ignored',
  sessionId: null,
  reason: 'Own MatrixRTC membership',
}
const NO_OPEN_SESSION: MatrixWebhookResult = {
  action: 'ignored',
  sessionId: null,
  reason: 'No open tutoring session for this room',
}

/**
 * Translates a membership that says its sender is in the call into `studentJoined`. Renewals and
 * repeated joins come through here too: `studentJoined` keeps an agent already dispatched.
 */
async function memberJoined(
  session: TutoringSessionRow,
  event: MatrixMembershipEvent,
  identity: string | undefined
): Promise<MatrixWebhookResult> {
  // There the worker reports who joins; a readable membership is a leftover or a mistake.
  if (session.callRoomEncrypted) {
    return {
      action: 'ignored',
      sessionId: session.id,
      reason: 'The worker reports who joins an encrypted call',
    }
  }
  // The agent must join the participants' room, not the one minted at session creation. A member
  // without a LiveKit identity (older clients) falls back to the session's own room; one with an
  // identity but no connection has left, so dispatching would only open an empty room.
  const callRoom = await resolveCallRoom(event, identity)
  if (callRoom.kind === 'not_connected') {
    return {
      action: 'ignored',
      sessionId: session.id,
      reason: 'Call member is not connected to LiveKit',
    }
  }
  const active = await studentJoined({
    session,
    matrixUserId: event.sender,
    joinedAt: new Date(event.origin_server_ts),
    livekitRoomName: callRoom.kind === 'found' ? callRoom.roomName : null,
  })
  return { action: 'dispatched', sessionId: active.id }
}

/** Handles a `call.member` state event, sent by Element Call in `compatibility`. */
export async function handleCallMemberEvent(
  event: MatrixCallMemberEvent
): Promise<MatrixWebhookResult> {
  // The agent's own memberships come back through the appservice; none is a student joining.
  if (isAgentAccount(event.sender, env.MATRIX_BOT_USER_ID)) return OWN_MEMBERSHIP
  const session = await findOpenSession(event)
  if (!session) return NO_OPEN_SESSION
  if (!hasJoinedCall(event)) return { action: 'member_left', sessionId: session.id }
  return memberJoined(session, event, livekitIdentityOf(event))
}

/** Handles an `m.rtc.member` sticky event, sent by Element Call in `matrix_2_0`. */
async function handleRtcMemberEvent(event: MatrixRtcMemberEvent): Promise<MatrixWebhookResult> {
  if (isAgentAccount(event.sender, env.MATRIX_BOT_USER_ID)) return OWN_MEMBERSHIP
  const session = await findOpenSession(event)
  if (!session) return NO_OPEN_SESSION
  const { member } = event.content
  // Often the late leave of a tab the student already replaced, so it never means they left.
  if (member.membership === 'leave') return { action: 'membership_ended', sessionId: session.id }
  return memberJoined(session, event, hashedLivekitIdentity(event.sender, member.id))
}

/** Translates a MatrixRTC call membership, in either format, into what it means for the session. */
export function handleMembershipEvent(event: MatrixMembershipEvent): Promise<MatrixWebhookResult> {
  return event.type === RTC_MEMBER_EVENT_TYPE
    ? handleRtcMemberEvent(event)
    : handleCallMemberEvent(event)
}

/**
 * Announces the agent as a MatrixRTC call member. The delayed leave is scheduled first (as
 * Element Call does), so a crash between the two steps can never leave a ghost membership.
 */
async function publishAgentMembership(
  sessionId: string,
  roomId: string
): Promise<AgentPresenceResult> {
  // The bot may have been removed from the room (the session just ended).
  if (!(await joinRoom(roomId))) return { matrixMembership: 'not_applicable' }
  await ensureDisplayName(AGENT_DISPLAY_NAME)
  if (!(await supportsStickyEvents())) {
    logger.error('The homeserver has sticky events off (msc4354_enabled); MoniBot stays hidden', {
      sessionId,
    })
    return { matrixMembership: 'not_applicable' }
  }
  const transport = await getLivekitTransport()
  if (!transport) {
    logger.warn('The homeserver advertises no LiveKit transport; agent membership not published', {
      sessionId,
    })
    return { matrixMembership: 'not_applicable' }
  }
  // Cancel every pending leave of this membership, including those scheduled before an API
  // restart (lost from `publishedMemberships`), or one would fire later and hide the agent.
  publishedMemberships.delete(sessionId)
  const pending = pendingAgentLeaves(await listDelayedEvents(), roomId, env.MATRIX_BOT_USER_ID)
  for (const delayId of pending) await updateDelayedEvent(delayId, 'cancel')
  const delayId = await scheduleStickyEvent(
    roomId,
    RTC_MEMBER_EVENT_TYPE,
    agentLeave(env.MATRIX_BOT_USER_ID),
    { stickyMs: MEMBERSHIP_STICKY_MS, delayMs: DELAYED_LEAVE_MS }
  )
  await sendAgentMembership(roomId, transport)
  publishedMemberships.set(sessionId, { delayId, publishedAt: Date.now() })
  logger.info('Agent MatrixRTC membership published', { sessionId })
  return { matrixMembership: 'published' }
}

function sendAgentMembership(roomId: string, transport: LivekitFocus): Promise<void> {
  return sendStickyEvent(
    roomId,
    RTC_MEMBER_EVENT_TYPE,
    agentMembership(env.MATRIX_BOT_USER_ID, transport),
    MEMBERSHIP_STICKY_MS
  )
}

/**
 * Keeps the agent's membership alive: holds back its delayed leave and, before the homeserver stops
 * showing the membership, sends it again. Returns false when it must be published from scratch.
 */
async function refreshAgentMembership(sessionId: string, roomId: string): Promise<boolean> {
  const published = publishedMemberships.get(sessionId)
  if (!published || !(await updateDelayedEvent(published.delayId, 'restart'))) return false
  if (isMembershipRenewalDue(published.publishedAt, Date.now())) {
    const transport = await getLivekitTransport()
    if (!transport) return false
    await sendAgentMembership(roomId, transport)
    publishedMemberships.set(sessionId, { ...published, publishedAt: Date.now() })
    logger.info('Agent MatrixRTC membership renewed', { sessionId })
  }
  return true
}

async function withdrawAgentMembership(
  sessionId: string,
  roomId: string
): Promise<AgentPresenceResult> {
  const published = publishedMemberships.get(sessionId)
  publishedMemberships.delete(sessionId)
  if (published) await updateDelayedEvent(published.delayId, 'cancel')
  // Ending a session closes its room, usually before the worker reports that it left.
  if (!(await isInRoom(roomId))) return { matrixMembership: 'not_applicable' }
  await sendStickyEvent(
    roomId,
    RTC_MEMBER_EVENT_TYPE,
    agentLeave(env.MATRIX_BOT_USER_ID),
    MEMBERSHIP_STICKY_MS
  )
  logger.info('Agent MatrixRTC membership withdrawn', { sessionId })
  return { matrixMembership: 'removed' }
}

/**
 * Mirrors the worker's presence in a session as the agent's MatrixRTC membership, which is what
 * makes Element Call show the agent.
 */
export function updateAgentPresence(
  sessionId: string,
  state: AgentPresenceState
): Promise<AgentPresenceResult> {
  // One at a time: a renewal overtaken by `left` would send a join that nothing withdraws.
  const previous = presenceUpdates.get(sessionId) ?? Promise.resolve()
  const update = previous.then(() => applyAgentPresence(sessionId, state))
  const settled = update.then(
    () => undefined,
    () => undefined
  )
  presenceUpdates.set(sessionId, settled)
  void settled.then(() => {
    if (presenceUpdates.get(sessionId) === settled) presenceUpdates.delete(sessionId)
  })
  return update
}

async function applyAgentPresence(
  sessionId: string,
  state: AgentPresenceState
): Promise<AgentPresenceResult> {
  const session = await getSessionRow(sessionId)
  // In an encrypted call the worker announces MoniBot itself.
  if (!session.matrixRoomId || session.callRoomEncrypted) {
    return { matrixMembership: 'not_applicable' }
  }
  const roomId = session.matrixRoomId
  if (state === 'left') return withdrawAgentMembership(sessionId, roomId)
  if (state === 'heartbeat' && (await refreshAgentMembership(sessionId, roomId))) {
    return { matrixMembership: 'refreshed' }
  }
  // Also a heartbeat whose delayed leave already fired or was forgotten (API restart).
  return publishAgentMembership(sessionId, roomId)
}
