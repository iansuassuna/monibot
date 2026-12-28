import { createLogger } from '@monibot/logger'
import { env } from '../env'
import { callRoomCreation, membersToRemove, roomCreatedBy } from '../lib/matrix-rtc'
import { addCallAccountToRoom, registerCallAccount } from './call-account.service'
import { createRoom, getRoomState, kickFromRoom, leaveRoom } from './matrix-client.service'
import { removeStudentDevices } from './matrix-students.service'

const logger = createLogger('MatrixRooms')

const CLOSED_REASON = 'Monitoria encerrada'

/**
 * Creates the Matrix room a tutoring session's call happens in, owned by the bot and with MoniBot's
 * call account already in it.
 */
export async function createCallRoom(name: string): Promise<string> {
  // First, so that a homeserver without the account's registration leaves no room behind.
  await registerCallAccount()
  const roomId = await createRoom(callRoomCreation({ name, botUserId: env.MATRIX_BOT_USER_ID }))
  try {
    await addCallAccountToRoom(roomId)
  } catch (error) {
    await abandonCallRoom(roomId)
    throw error
  }
  logger.info('Call room created', { roomId })
  return roomId
}

/** Leaves a new room whose session could not be created. Best effort, as is `closeCallRoom`. */
export async function abandonCallRoom(roomId: string): Promise<void> {
  try {
    for (const userId of membersToRemove(await getRoomState(roomId), env.MATRIX_BOT_USER_ID)) {
      await kickFromRoom(roomId, userId, CLOSED_REASON)
    }
    await leaveRoom(roomId)
  } catch (error) {
    logger.warn('Could not leave the room of a session that was not created', { roomId, error })
  }
}

/**
 * Closes a session's call room once the session ends: removes the students and pending invites,
 * then the bot leaves. Rooms the bot did not create (older sessions could link an existing call)
 * are left untouched. Best effort: ending a session must not fail because Matrix is down.
 */
export async function closeCallRoom(roomId: string, sessionId: string): Promise<void> {
  try {
    const state = await getRoomState(roomId)
    if (!roomCreatedBy(state, env.MATRIX_BOT_USER_ID)) return
    const members = membersToRemove(state, env.MATRIX_BOT_USER_ID)
    for (const userId of members) {
      if (isStudentAccount(userId)) await removeStudentDevices(userId, sessionId)
      await kickFromRoom(roomId, userId, CLOSED_REASON)
    }
    await leaveRoom(roomId)
    logger.info('Call room closed', { roomId, removed: members.length })
  } catch (error) {
    logger.warn('Could not close the call room of an ended session', { roomId, error })
  }
}

/** Accounts the API created for students (the appservice's `@aluno-…` namespace). */
export function isStudentAccount(userId: string): boolean {
  const server = env.MATRIX_BOT_USER_ID.slice(env.MATRIX_BOT_USER_ID.indexOf(':') + 1)
  return userId.startsWith('@aluno-') && userId.endsWith(`:${server}`)
}
