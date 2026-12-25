import type { TutoringSessionRow } from '@monibot/db'
import { createLogger } from '@monibot/logger'
import { env } from '../env'
import { agentLivekitIdentity } from '../lib/matrix-rtc'
import { ensureAgentDispatched } from './livekit.service'
import { recordParticipant } from './session-participants.service'
import { adoptCallRoom, markSessionActive } from './sessions.service'

const logger = createLogger('CallService')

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
