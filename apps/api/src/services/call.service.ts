import type { TutoringSessionRow } from '@monibot/db'
import { createLogger } from '@monibot/logger'
import type {
  AgentCallCredentials,
  CreateTutoringSession,
  MatrixCallCredentials,
  TutoringSession,
} from '@monibot/types'
import { env } from '../env'
import { HttpError, upstreamUnavailable } from '../lib/http-error'
import {
  agentLivekitIdentity,
  callFocusFromRoomState,
  ENCRYPT_NEW_CALL_ROOMS,
  roomCreatedBy,
} from '../lib/matrix-rtc'
import { sessionEventHub } from '../lib/session-event-hub'
import { loginCallAccount, revokeCallAccount } from './call-account.service'
import { ensureAgentDispatched, retireSessionAgent } from './livekit.service'
import { getLivekitTransport, getRoomState } from './matrix-client.service'
import { closeCallRoom, createCallRoom } from './matrix-rooms.service'
import { type CallParticipant, loginStudentToCallRoom } from './matrix-students.service'
import { recordParticipant } from './session-participants.service'
import {
  adoptCallRoom,
  getAgentE2eeKey,
  getSessionRow,
  hasAdoptedCallRoom,
  insertSession,
  markSessionActive,
  markSessionEnded,
  toTutoringSession,
} from './sessions.service'

const logger = createLogger('CallService')

/** Creates a session with its own Matrix call room. */
export async function createSession(input: CreateTutoringSession): Promise<TutoringSession> {
  const callRoomEncrypted = ENCRYPT_NEW_CALL_ROOMS
  const matrixRoomId = await createCallRoom(input.title, callRoomEncrypted)
  return insertSession(input, { matrixRoomId, callRoomEncrypted })
}

/**
 * Gives a signed-in user what their page needs to join the session's call in embedded Element
 * Call. Only call rooms the API created qualify: some older sessions have none, or were linked to
 * a call started elsewhere.
 */
export async function enterCall(
  sessionId: string,
  participant: CallParticipant
): Promise<MatrixCallCredentials> {
  const row = await getSessionRow(sessionId)
  if (row.status === 'ended') throw new HttpError(409, 'CONFLICT', 'Tutoring session has ended')
  if (!row.matrixRoomId) {
    throw new HttpError(409, 'CONFLICT', 'Tutoring session has no Matrix call room')
  }
  const roomId = row.matrixRoomId
  const roomState = await getRoomState(roomId)
  if (!roomCreatedBy(roomState, env.MATRIX_BOT_USER_ID)) {
    throw new HttpError(409, 'CONFLICT', 'The call room was linked, not created by MoniBot')
  }

  const login = await loginStudentToCallRoom(sessionId, roomId, participant)
  const { sharedKey } = await getAgentE2eeKey(sessionId)
  if (!sharedKey) throw new HttpError(409, 'CONFLICT', 'Tutoring session has no call key')
  // A rejoin from the same device republishes an identical membership, which Synapse drops: no
  // event, no dispatch. The student is about to join, so make sure the agent will be there.
  // That membership is still in the room state.
  const wasInCall = callFocusFromRoomState(roomState, env.MATRIX_BOT_USER_ID) !== undefined
  if (wasInCall && hasAdoptedCallRoom(row)) {
    await ensureAgentDispatched(row.livekitRoomName, {
      sessionId,
      participantIdentity: agentLivekitIdentity(env.MATRIX_BOT_USER_ID),
    }).catch((error: unknown) =>
      logger.warn('Could not ensure the agent before the student joins', { sessionId, error })
    )
  }

  return {
    homeserverUrl: env.MATRIX_PUBLIC_URL ?? env.MATRIX_HOMESERVER_URL,
    elementCallUrl: env.ELEMENT_CALL_URL,
    ...login,
    roomId,
    callPassword: sharedKey,
  }
}

/**
 * Gives the worker a Matrix login for a session's encrypted call, on a new device. The session's
 * earlier login, left behind by a worker that died, stops working.
 */
export async function enterCallAsAgent(sessionId: string): Promise<AgentCallCredentials> {
  const row = await getSessionRow(sessionId)
  if (row.status === 'ended') throw new HttpError(409, 'CONFLICT', 'Tutoring session has ended')
  if (!row.callRoomEncrypted || !row.matrixRoomId) {
    throw new HttpError(409, 'CONFLICT', 'Tutoring session has no encrypted call room')
  }
  const transport = await getLivekitTransport()
  if (!transport) throw upstreamUnavailable('LiveKit transport')
  const login = await loginCallAccount(sessionId)
  // A session that ended meanwhile may have revoked its devices before this one existed.
  if ((await getSessionRow(sessionId)).status === 'ended') {
    await revokeCallAccount(sessionId)
    throw new HttpError(409, 'CONFLICT', 'Tutoring session has ended')
  }
  return { homeserverUrl: env.MATRIX_HOMESERVER_URL, ...login, roomId: row.matrixRoomId, transport }
}

/** A student entered a session's call, whichever Matrix event said so. */
export interface StudentJoinedFact {
  session: TutoringSessionRow
  matrixUserId: string
  joinedAt: Date
  /** LiveKit room the student is connected to; null when the member names no LiveKit identity. */
  livekitRoomName: string | null
}

/**
 * Records the student, adopts the call's LiveKit room, activates the session and dispatches the
 * agent there. Without a known room, the agent goes to the one the session already has.
 */
export async function studentJoined({
  session,
  matrixUserId,
  joinedAt,
  livekitRoomName,
}: StudentJoinedFact): Promise<TutoringSessionRow> {
  // The student is in the call either way: a failure here must not leave them without the agent.
  try {
    const recorded = await recordParticipant(session.id, { matrixUserId, joinedAt })
    if (!recorded) logger.warn('Call member has no web account', { sessionId: session.id })
  } catch (error) {
    logger.error('Could not record who joined the call', { sessionId: session.id, error })
  }
  const target = livekitRoomName === null ? session : await adoptCallRoom(session, livekitRoomName)
  const active = await markSessionActive(target)
  await ensureAgentDispatched(active.livekitRoomName, {
    sessionId: active.id,
    participantIdentity: agentLivekitIdentity(env.MATRIX_BOT_USER_ID),
  })
  logger.info('Agent dispatched from MatrixRTC membership', {
    sessionId: active.id,
    roomName: active.livekitRoomName,
  })
  return active
}

/**
 * Ends the session and takes everyone out of its call. An ended session is left unchanged, except
 * for logins of the shared call account that could not be revoked the first time.
 */
export async function endSession(id: string): Promise<TutoringSession> {
  const row = await getSessionRow(id)
  if (row.status === 'ended') {
    if (row.callRoomEncrypted) await revokeCallAccount(id)
    return toTutoringSession(row)
  }
  const ended = await markSessionEnded(row)
  sessionEventHub.publishEnded(id)
  await retireSessionAgent(row.livekitRoomName, id)
  if (row.callRoomEncrypted) await revokeCallAccount(id)
  if (row.matrixRoomId) await closeCallRoom(row.matrixRoomId, id)
  return toTutoringSession(ended)
}
