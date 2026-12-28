import { createLogger } from '@monibot/logger'
import type { AgentDispatchMetadata } from '@monibot/types'
import { AgentDispatchClient, RoomServiceClient } from 'livekit-server-sdk'
import { env, sessionGrants } from '../env'
import {
  AGENT_PARTICIPANT_KIND,
  DISPATCH_JOIN_GRACE_MS,
  dispatchSessionId,
  isAgentInRoom,
  isOrphanedDispatch,
  isSameDispatch,
  MAX_DISPATCH_ATTEMPTS,
  nextArrivalCheck,
} from '../lib/agent-dispatch'
import { ArrivalChecks } from '../lib/arrival-checks'
import { upstreamUnavailable } from '../lib/http-error'
import { sessionEventHub } from '../lib/session-event-hub'

const logger = createLogger('LivekitService')

/** Extra wait after the join grace period, so a dispatch past it counts as orphaned. */
const ARRIVAL_CHECK_MARGIN_MS = 2000
/**
 * First check on a dispatch: the page gives up after 20 s, before the join grace period has passed.
 */
const LOST_DISPATCH_CHECK_MS = 5000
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
 * dispatch already exists, so pages that ask for him never add a second agent. Any other agent in
 * the room is retired first: it would log this session's turns under another one.
 *
 * @returns whether the agent is in the room already; if not, it is on its way.
 */
export function ensureAgentDispatched(
  roomName: string,
  metadata: AgentDispatchMetadata
): Promise<boolean> {
  const attempt = 1
  // Pages often ask at the same moment: two that both found no dispatch would bring in two agents.
  return arrivalChecks.queue.run(roomName, () => dispatchMissingAgent(roomName, metadata, attempt))
}

const arrivalChecks = new ArrivalChecks()

async function dispatchMissingAgent(
  roomName: string,
  metadata: AgentDispatchMetadata,
  attempt: number
): Promise<boolean> {
  try {
    // Dispatch RPCs time out on a room that does not exist yet; createRoom is idempotent.
    await roomClient.createRoom({ name: roomName, emptyTimeout: ROOM_EMPTY_TIMEOUT_S })
    const existing = (await dispatchClient.listDispatch(roomName)).find(
      (dispatch) =>
        dispatch.agentName === env.LIVEKIT_AGENT_NAME && isSameDispatch(dispatch.metadata, metadata)
    )
    if (existing) {
      const agentInRoom = isAgentInRoom(await roomClient.listParticipants(roomName))
      const orphaned = isOrphanedDispatch({
        createdAtNs: existing.state?.createdAt,
        agentInRoom,
        agentJoinedAtMs: sessionEventHub.agentJoinedAt(metadata.sessionId),
        nowMs: Date.now(),
      })
      if (!orphaned) return agentInRoom
      // A restarted worker leaves its dispatch behind; without replacing it no agent ever returns.
      logger.warn('Replacing an orphaned agent dispatch', {
        roomName,
        sessionId: metadata.sessionId,
      })
      await dispatchClient.deleteDispatch(existing.id, roomName)
    }
    await retireAgents(roomName, (existing) => !isSameDispatch(existing, metadata))
    await dispatchClient.createDispatch(roomName, env.LIVEKIT_AGENT_NAME, {
      // Signed for each dispatch: one that is repeated later would carry an expired one.
      metadata: JSON.stringify({
        ...metadata,
        grant: sessionGrants?.issue(metadata.sessionId, Date.now()),
      } satisfies AgentDispatchMetadata),
    })
    logger.info('Agent dispatched', { roomName, sessionId: metadata.sessionId, attempt })
    watchAgentArrival(roomName, metadata, attempt)
    return false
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
  const lateMs = DISPATCH_JOIN_GRACE_MS + ARRIVAL_CHECK_MARGIN_MS
  const check = () => checkAgentArrival(roomName, metadata, attempt)
  const failed = (error: unknown) =>
    logger.warn('Agent arrival check failed', { roomName, sessionId: metadata.sessionId, error })
  arrivalChecks.watch(
    roomName,
    LOST_DISPATCH_CHECK_MS,
    lateMs,
    () => replaceLostDispatch(roomName, metadata, attempt),
    check,
    failed
  )
}

/** Dispatches again when LiveKit has already dropped the dispatch; a slow agent keeps his. */
async function replaceLostDispatch(
  roomName: string,
  metadata: AgentDispatchMetadata,
  attempt: number
): Promise<void> {
  const dispatches = await dispatchClient.listDispatch(roomName)
  if (dispatches.some((dispatch) => isSameDispatch(dispatch.metadata, metadata))) return
  await checkAgentArrival(roomName, metadata, attempt)
}

async function checkAgentArrival(
  roomName: string,
  metadata: AgentDispatchMetadata,
  attempt: number
): Promise<void> {
  const participants = await roomClient.listParticipants(roomName)
  const next = nextArrivalCheck({
    agentInRoom: isAgentInRoom(participants),
    studentWaiting:
      participants.some((participant) => participant.kind !== AGENT_PARTICIPANT_KIND) ||
      // The page opens the call only once the agent is there.
      sessionEventHub.isWatched(metadata.sessionId),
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
  // The check already holds the room queue.
  await dispatchMissingAgent(roomName, metadata, attempt + 1)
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
