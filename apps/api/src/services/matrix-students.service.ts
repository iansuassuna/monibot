import type { MatrixCallCredentials } from '@monibot/types'
import { env } from '../env'
import {
  sessionDeviceId,
  sessionDeviceName,
  studentMatrixLocalpart,
  studentMatrixUserId,
} from '../lib/matrix-rtc'
import {
  ensureDisplayName,
  inviteToRoom,
  joinRoomAs,
  loginAppserviceUser,
  registerAppserviceUser,
} from './matrix-client.service'

export interface CallParticipant {
  /** Web (Better Auth) user id. */
  id: string
  name: string
}

/**
 * Puts a signed-in user in a session's call room with their own Matrix account (created on first
 * use, in the appservice namespace) and logs them in on the session's fixed device
 * (`sessionDeviceId`), so every page load joins as the same LiveKit identity. Ending the session
 * deletes the device, revoking every token issued on it.
 */
export async function loginStudentToCallRoom(
  sessionId: string,
  roomId: string,
  participant: CallParticipant
): Promise<Pick<MatrixCallCredentials, 'userId' | 'deviceId' | 'accessToken'>> {
  const localpart = studentMatrixLocalpart(participant.id)
  const userId = studentMatrixUserId(participant.id, env.MATRIX_BOT_USER_ID)
  await registerAppserviceUser(localpart)
  await ensureDisplayName(participant.name, userId)
  await inviteToRoom(roomId, userId)
  await joinRoomAs(roomId, userId)
  const { deviceId, accessToken } = await loginAppserviceUser(localpart, {
    id: sessionDeviceId(sessionId),
    name: sessionDeviceName(sessionId),
  })
  return { userId, deviceId, accessToken }
}
