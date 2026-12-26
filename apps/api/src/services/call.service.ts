import { setTimeout as sleep } from 'node:timers/promises'
import type { TutoringSessionRow } from '@monibot/db'
import { createLogger } from '@monibot/logger'
import type {
  AgentCallCredentials,
  AgentCallResult,
  CreateTutoringSession,
  StudentArrival,
  StudentArrivalResult,
  StudentCallCredentials,
  TutoringSession,
} from '@monibot/types'
import { env } from '../env'
import { HttpError, upstreamUnavailable } from '../lib/http-error'
import {
  agentLivekitIdentity,
  callAccountUserId,
  callFocusFromRoomState,
  ENCRYPT_NEW_CALL_ROOMS,
  isAgentAccount,
  pollUntil,
  roomCreatedBy,
} from '../lib/matrix-rtc'
import { sessionEventHub } from '../lib/session-event-hub'
import { loginCallAccount, revokeCallAccount } from './call-account.service'
import { ensureAgentDispatched, retireSessionAgent } from './livekit.service'
import { findCallLivekitRoom, getLivekitTransport, getRoomState } from './matrix-client.service'
import { closeCallRoom, createCallRoom } from './matrix-rooms.service'
import {
  type CallParticipant,
  loginStudentOnNewDevice,
  loginStudentToCallRoom,
  removeStudentDevices,
} from './matrix-students.service'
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
): Promise<StudentCallCredentials> {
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

  if (row.callRoomEncrypted) return enterEncryptedCall(row, roomId, participant)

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
    encrypted: false,
    callPassword: sharedKey,
  }
}

/**
 * Nobody can read a presence sent before their device existed, so in an encrypted call MoniBot is
 * called first and the page opens the call once he is there.
 */
async function enterEncryptedCall(
  session: TutoringSessionRow,
  roomId: string,
  participant: CallParticipant
): Promise<StudentCallCredentials> {
  const [login] = await Promise.all([
    loginStudentOnNewDevice(session.id, roomId, participant),
    callAgent(session, roomId),
  ])
  // A session that ended meanwhile may have revoked its devices before this one existed.
  if ((await getSessionRow(session.id)).status === 'ended') {
    await removeStudentDevices(login.userId, session.id)
    throw new HttpError(409, 'CONFLICT', 'Tutoring session has ended')
  }
  return {
    homeserverUrl: env.MATRIX_PUBLIC_URL ?? env.MATRIX_HOMESERVER_URL,
    elementCallUrl: env.ELEMENT_CALL_URL,
    ...login,
    roomId,
    encrypted: true,
  }
}

/** How long an agent that is in LiveKit but not in the call gets to finish arriving or leaving. */
const AGENT_SETTLE_TIMEOUT_MS = 20_000
const AGENT_SETTLE_POLL_MS = 500
/** The page waits for the answer only this long, and for MoniBot by the session's events. */
const AGENT_CALL_ANSWER_MS = 5000

/**
 * Brings MoniBot into an encrypted call, whose LiveKit room is asked for on the first time, unless
 * he is there or on his way.
 */
async function callAgent(session: TutoringSessionRow, roomId: string): Promise<AgentCallResult> {
  const accountUserId = callAccountUserId(env.MATRIX_BOT_USER_ID)
  const { livekitRoomName } = hasAdoptedCallRoom(session)
    ? session
    : await adoptCallRoom(session, await findCallLivekitRoom(roomId, accountUserId))
  const settling = settleAgent(session.id, livekitRoomName, accountUserId)
  settling.catch((error: unknown) =>
    logger.warn('Could not bring the agent into the call', { sessionId: session.id, error })
  )
  const outcome = await Promise.race([settling, sleep(AGENT_CALL_ANSWER_MS)])
  return { outcome: outcome ?? 'called' }
}

/**
 * Dispatches the agent if he is missing. One who is in LiveKit without being in the call is either
 * arriving or leaving: he is followed until it is clear which, or nobody would replace him.
 */
async function settleAgent(
  sessionId: string,
  livekitRoomName: string,
  accountUserId: string
): Promise<AgentCallResult['outcome'] | undefined> {
  const hasEnded = async () => (await getSessionRow(sessionId)).status === 'ended'
  const outcome = await pollUntil(
    async (): Promise<AgentCallResult['outcome'] | undefined> => {
      if (await hasEnded()) return 'called'
      // Read first: an agent who arrives during the lookup is not one who has gone.
      const wasPresent = sessionEventHub.isAgentPresent(sessionId)
      const inRoom = await ensureAgentDispatched(livekitRoomName, {
        sessionId,
        callAccountUserId: accountUserId,
      })
      if (inRoom) return sessionEventHub.isAgentPresent(sessionId) ? 'already_in_call' : undefined
      // His worker died without saying so: the pages must wait for the next one.
      if (wasPresent) sessionEventHub.reportAgentPresence(sessionId, 'left')
      return 'called'
    },
    { timeoutMs: AGENT_SETTLE_TIMEOUT_MS, intervalMs: AGENT_SETTLE_POLL_MS }
  )
  // The end of the session may have retired its agent just before this one was dispatched.
  if (await hasEnded()) await retireSessionAgent(livekitRoomName, sessionId)
  else if (!outcome) logger.warn('The agent is in LiveKit but not in the call', { sessionId })
  return outcome
}

/** The open session of an encrypted call; any other gets a 409. */
async function getEncryptedCall(sessionId: string) {
  const session = await getSessionRow(sessionId)
  if (session.status === 'ended') throw new HttpError(409, 'CONFLICT', 'Tutoring session has ended')
  if (!session.callRoomEncrypted || !session.matrixRoomId) {
    throw new HttpError(409, 'CONFLICT', 'Tutoring session has no encrypted call room')
  }
  return { session, roomId: session.matrixRoomId }
}

/** Calls MoniBot for a page whose call he has left or never reached. */
export async function callAgentAgain(sessionId: string): Promise<AgentCallResult> {
  const { session, roomId } = await getEncryptedCall(sessionId)
  const result = await callAgent(session, roomId)
  await getEncryptedCall(sessionId)
  return result
}

/**
 * Gives the worker a Matrix login for a session's encrypted call, on a new device. The session's
 * earlier login, left behind by a worker that died, stops working.
 */
export async function enterCallAsAgent(sessionId: string): Promise<AgentCallCredentials> {
  const { roomId } = await getEncryptedCall(sessionId)
  const transport = await getLivekitTransport()
  if (!transport) throw upstreamUnavailable('LiveKit transport')
  const login = await loginCallAccount(sessionId)
  // A session that ended meanwhile may have revoked its devices before this one existed.
  if ((await getSessionRow(sessionId)).status === 'ended') {
    await revokeCallAccount(sessionId)
    throw new HttpError(409, 'CONFLICT', 'Tutoring session has ended')
  }
  return { homeserverUrl: env.MATRIX_HOMESERVER_URL, ...login, roomId, transport }
}

/** A student entered a session's call, whichever Matrix event said so. */
export interface StudentJoinedFact {
  session: TutoringSessionRow
  matrixUserId: string
  joinedAt: Date
  /** LiveKit room the student is connected to; null when the member names no LiveKit identity. */
  livekitRoomName: string | null
}

/** Records who joined; false when the Matrix account belongs to no web account. */
async function recordStudent(
  sessionId: string,
  { matrixUserId, joinedAt }: Pick<StudentJoinedFact, 'matrixUserId' | 'joinedAt'>
): Promise<boolean> {
  const recorded = await recordParticipant(sessionId, { matrixUserId, joinedAt })
  if (!recorded) logger.warn('Call member has no web account', { sessionId })
  return recorded
}

/**
 * Records the student and activates the session, from what the worker read in the encrypted room.
 * A failure is an error for the worker, which reports again: MoniBot is in the call already.
 */
export async function studentArrived(
  sessionId: string,
  { matrixUserId, joinedAt }: StudentArrival
): Promise<StudentArrivalResult> {
  const { session } = await getEncryptedCall(sessionId)
  if (isAgentAccount(matrixUserId, env.MATRIX_BOT_USER_ID)) return { recorded: false }
  const arrivedAt = new Date(joinedAt)
  const recorded = await recordStudent(sessionId, { matrixUserId, joinedAt: arrivedAt })
  await markSessionActive(session, arrivedAt)
  return { recorded }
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
    await recordStudent(session.id, { matrixUserId, joinedAt })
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
  await retireSessionAgent(ended.livekitRoomName, id)
  if (row.callRoomEncrypted) await revokeCallAccount(id)
  if (row.matrixRoomId) await closeCallRoom(row.matrixRoomId, id)
  return toTutoringSession(ended)
}
