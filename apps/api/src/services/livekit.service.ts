import { createLogger } from '@monibot/logger'
import type { AgentDispatchMetadata } from '@monibot/types'
import { AgentDispatchClient, RoomServiceClient, TwirpError } from 'livekit-server-sdk'
import { env } from '../env'
import {
  DISPATCH_JOIN_GRACE_MS,
  dispatchSessionId,
  isOrphanedDispatch,
  isSameDispatch,
  MAX_DISPATCH_ATTEMPTS,
  nextArrivalCheck,
} from '../lib/agent-dispatch'
import { upstreamUnavailable } from '../lib/http-error'

const logger = createLogger('LivekitService')

/** `ParticipantInfo_Kind.AGENT` from @livekit/protocol, which livekit-server-sdk does not re-export. */
const AGENT_PARTICIPANT_KIND = 4
/** Extra wait after the join grace period, so a dispatch past it counts as orphaned. */
const ARRIVAL_CHECK_MARGIN_MS = 2000
/** Seconds an agent-only room survives without a human participant. */
const ROOM_EMPTY_TIMEOUT_S = 300

/** LiveKit's server API speaks HTTP on the same host as the `ws(s)://` signalling URL. */
const livekitHttpUrl = env.LIVEKIT_URL.replace(/^ws(s?):\/\//, 'http$1://')

const roomClient = new RoomServiceClient(
  livekitHttpUrl,
  env.LIVEKIT_API_KEY,
  env.LIVEKIT_API_SECRET
)

const dispatchClient = new AgentDispatchClient(
  livekitHttpUrl,
  env.LIVEKIT_API_KEY,
  env.LIVEKIT_API_SECRET
)

/**
 * Deletes the MoniBot dispatches in `roomName` that `shouldRetire` selects and, when any existed,
 * disconnects the agent participants, so their jobs end and stop logging to that session.
 */
async function retireAgents(
  roomName: string,
  shouldRetire: (metadata: string) => boolean
): Promise<void> {
  const dispatches = (await dispatchClient.listDispatch(roomName)).filter(
    (dispatch) => dispatch.agentName === env.LIVEKIT_AGENT_NAME && shouldRetire(dispatch.metadata)
  )
  if (dispatches.length === 0) return
  for (const dispatch of dispatches) await dispatchClient.deleteDispatch(dispatch.id, roomName)
  const agents = (await roomClient.listParticipants(roomName)).filter(
    (participant) => participant.kind === AGENT_PARTICIPANT_KIND
  )
  for (const agent of agents) await roomClient.removeParticipant(roomName, agent.identity)
  logger.info('Agent retired from room', { roomName, dispatches: dispatches.length })
}

/**
 * Dispatches the MoniBot worker into `roomName` for `metadata.sessionId` unless that session's
 * dispatch already exists, so repeated credential requests and Matrix events never add a second
 * agent. Element Call reuses one LiveKit room per Matrix room, so an agent left over from an
 * earlier session is retired first: it would otherwise log this session's turns under that one.
 * So is one with another identity, which the call would no longer show.
 */
export function ensureAgentDispatched(
  roomName: string,
  metadata: AgentDispatchMetadata
): Promise<void> {
  return dispatchAgent(roomName, metadata, 1)
}

async function dispatchAgent(
  roomName: string,
  metadata: AgentDispatchMetadata,
  attempt: number
): Promise<void> {
  try {
    // Dispatch RPCs time out on a room that does not exist yet; createRoom is idempotent.
    await roomClient.createRoom({ name: roomName, emptyTimeout: ROOM_EMPTY_TIMEOUT_S })
    const existing = (await dispatchClient.listDispatch(roomName)).find(
      (dispatch) =>
        dispatch.agentName === env.LIVEKIT_AGENT_NAME && isSameDispatch(dispatch.metadata, metadata)
    )
    if (existing) {
      const agentInRoom = (await roomClient.listParticipants(roomName)).some(
        (participant) =>
          participant.kind === AGENT_PARTICIPANT_KIND &&
          participant.identity === metadata.participantIdentity
      )
      const orphaned = isOrphanedDispatch({
        createdAtNs: existing.state?.createdAt,
        agentInRoom,
        nowMs: Date.now(),
      })
      if (!orphaned) return
      // A restarted worker leaves its dispatch behind; without replacing it no agent ever returns.
      logger.warn('Replacing an orphaned agent dispatch', {
        roomName,
        sessionId: metadata.sessionId,
      })
      await dispatchClient.deleteDispatch(existing.id, roomName)
    }
    await retireAgents(roomName, (existing) => !isSameDispatch(existing, metadata))
    await dispatchClient.createDispatch(roomName, env.LIVEKIT_AGENT_NAME, {
      metadata: JSON.stringify(metadata),
    })
    logger.info('Agent dispatched', { roomName, sessionId: metadata.sessionId, attempt })
    watchAgentArrival(roomName, metadata, attempt)
  } catch (error) {
    logger.error('Agent dispatch failed', { roomName, error })
    throw upstreamUnavailable('LiveKit', error)
  }
}

/**
 * Checks, once the join grace period has passed, that the dispatched agent actually arrived, and
 * dispatches again otherwise: LiveKit drops a job no worker took (e.g. one answering late while
 * another job ends) and removes the dispatch, leaving the student alone in the call.
 */
function watchAgentArrival(roomName: string, metadata: AgentDispatchMetadata, attempt: number) {
  setTimeout(() => {
    checkAgentArrival(roomName, metadata, attempt).catch((error: unknown) =>
      logger.warn('Agent arrival check failed', { roomName, sessionId: metadata.sessionId, error })
    )
  }, DISPATCH_JOIN_GRACE_MS + ARRIVAL_CHECK_MARGIN_MS)
}

async function checkAgentArrival(
  roomName: string,
  metadata: AgentDispatchMetadata,
  attempt: number
): Promise<void> {
  const participants = await roomClient.listParticipants(roomName)
  const next = nextArrivalCheck({
    agentInRoom: participants.some(
      (participant) =>
        participant.kind === AGENT_PARTICIPANT_KIND &&
        participant.identity === metadata.participantIdentity
    ),
    studentInRoom: participants.some((participant) => participant.kind !== AGENT_PARTICIPANT_KIND),
    attempt,
  })
  if (next === 'arrived') return
  if (next === 'give_up') {
    if (attempt >= MAX_DISPATCH_ATTEMPTS) {
      logger.error('Agent never joined the call; the student can rejoin to try again', {
        roomName,
        sessionId: metadata.sessionId,
        attempts: attempt,
      })
    }
    return
  }
  logger.warn('Agent did not join after its dispatch; dispatching again', {
    roomName,
    sessionId: metadata.sessionId,
    attempt,
  })
  await dispatchAgent(roomName, metadata, attempt + 1)
}

/**
 * Removes a session's agent from its room when the session ends. Best effort: ending a session
 * must not fail because LiveKit is down, and `ensureAgentDispatched` retires leftovers anyway.
 */
export async function retireSessionAgent(roomName: string, sessionId: string): Promise<void> {
  try {
    // A closed room has no agent left, and dispatch RPCs on a missing room time out.
    const [room] = await roomClient.listRooms([roomName])
    if (!room) return
    await retireAgents(roomName, (metadata) => dispatchSessionId(metadata) === sessionId)
  } catch (error) {
    logger.warn('Could not retire the agent of an ended session', { roomName, sessionId, error })
  }
}

/** A room listed a moment ago may close before its participants are read: it then has none. */
async function participantsOfOpenRoom(roomName: string) {
  try {
    return await roomClient.listParticipants(roomName)
  } catch (error) {
    if (error instanceof TwirpError && error.status === 404) return []
    throw error
  }
}

/**
 * Name of the LiveKit room where a participant with any of `identities` is connected, if any.
 * Element Call participants join rooms named by lk-jwt-service, so this is how the agent finds
 * their room.
 */
export async function findRoomWithParticipant(identities: string[]): Promise<string | undefined> {
  try {
    for (const room of await roomClient.listRooms()) {
      const participants = await participantsOfOpenRoom(room.name)
      if (participants.some((participant) => identities.includes(participant.identity)))
        return room.name
    }
    return undefined
  } catch (error) {
    logger.error('LiveKit room lookup failed', { error })
    throw upstreamUnavailable('LiveKit', error)
  }
}
