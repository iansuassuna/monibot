import { createLogger } from '@monibot/logger'
import { env } from '../env'
import {
  callMembershipStateKey,
  callRoomCreation,
  membersToRemove,
  roomCreatedBy,
} from '../lib/matrix-rtc'
import { addCallAccountToRoom, registerCallAccount } from './call-account.service'
import {
  clearCallMembership,
  createRoom,
  deleteDeviceOf,
  getRoomState,
  kickFromRoom,
  leaveRoom,
  sessionDevicesOf,
} from './matrix-client.service'

const logger = createLogger('MatrixRooms')

const CLOSED_REASON = 'Monitoria encerrada'

/**
 * Creates the Matrix room a tutoring session's call happens in, owned by the bot. An encrypted one
 * already has MoniBot's call account in it.
 */
export async function createCallRoom(name: string, encrypted: boolean): Promise<string> {
  // First, so that a homeserver without the account's registration leaves no room behind.
  if (encrypted) await registerCallAccount()
  const roomId = await createRoom(
    callRoomCreation({ name, botUserId: env.MATRIX_BOT_USER_ID, encrypted })
  )
  if (encrypted) await addCallAccountToRoom(roomId)
  logger.info('Call room created', { roomId, encrypted })
  return roomId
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
      if (isStudentAccount(userId)) await revokeSessionDevices(userId, sessionId, roomId)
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

/**
 * Deletes the devices issued to a student for a session, invalidating their access tokens, and
 * withdraws their call memberships: Element Call schedules its own leave an hour ahead, so a
 * revoked device would otherwise linger in the call as an empty tile.
 */
export async function revokeSessionDevices(
  userId: string,
  sessionId: string,
  roomId: string
): Promise<void> {
  for (const deviceId of await sessionDevicesOf(userId, sessionId)) {
    await deleteDeviceOf(userId, deviceId)
    await clearCallMembership(roomId, userId, callMembershipStateKey(userId, deviceId))
  }
}
