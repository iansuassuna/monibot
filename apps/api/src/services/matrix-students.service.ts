import { createLogger } from '@monibot/logger'
import type { MatrixCallCredentials } from '@monibot/types'
import { env } from '../env'
import {
  newSessionDeviceId,
  sessionDeviceId,
  sessionDeviceName,
  studentMatrixLocalpart,
  studentMatrixUserId,
} from '../lib/matrix-rtc'
import {
  deleteDeviceOf,
  ensureDisplayName,
  inviteToRoom,
  joinRoomAs,
  loginAppserviceUser,
  registerAppserviceUser,
  sessionDevicesOf,
} from './matrix-client.service'

const logger = createLogger('MatrixStudents')

type StudentLogin = Pick<MatrixCallCredentials, 'userId' | 'deviceId' | 'accessToken'>

export interface CallParticipant {
  /** Web (Better Auth) user id. */
  id: string
  name: string
}

/**
 * Puts a signed-in user in a session's call room with their own Matrix account, created on first
 * use in the appservice namespace.
 */
async function addStudentToRoom(roomId: string, participant: CallParticipant) {
  const localpart = studentMatrixLocalpart(participant.id)
  const userId = studentMatrixUserId(participant.id, env.MATRIX_BOT_USER_ID)
  await registerAppserviceUser(localpart)
  await ensureDisplayName(participant.name, userId)
  await inviteToRoom(roomId, userId)
  await joinRoomAs(roomId, userId)
  return { localpart, userId }
}

/**
 * Puts the user in the call room (`addStudentToRoom`) and logs them in on the session's fixed device
 * (`sessionDeviceId`), so every page load joins as the same LiveKit identity. Ending the session
 * deletes the device, revoking every token issued on it.
 */
export async function loginStudentToCallRoom(
  sessionId: string,
  roomId: string,
  participant: CallParticipant
): Promise<StudentLogin> {
  const { localpart, userId } = await addStudentToRoom(roomId, participant)
  const { deviceId, accessToken } = await loginAppserviceUser(localpart, {
    id: sessionDeviceId(sessionId),
    name: sessionDeviceName(sessionId),
  })
  return { userId, deviceId, accessToken }
}

interface OverlappingLogins {
  running: number
  deviceIds: Set<string>
}

/** Logins in progress per student and session, with the devices they were given. */
const overlapping = new Map<string, OverlappingLogins>()

/**
 * The same for an encrypted call, on a new device: a page keeps its encryption keys in memory, so no
 * other page load can take its device over. The student's earlier devices in the session are removed,
 * or every message would still be encrypted for them. Logins in progress at the same time keep each
 * other's device: neither page is an earlier one.
 */
export async function loginStudentOnNewDevice(
  sessionId: string,
  roomId: string,
  participant: CallParticipant
): Promise<StudentLogin> {
  const key = `${sessionId} ${participant.id}`
  const group = overlapping.get(key) ?? { running: 0, deviceIds: new Set<string>() }
  overlapping.set(key, group)
  const id = newSessionDeviceId(sessionId)
  group.running++
  group.deviceIds.add(id)
  try {
    const { localpart, userId } = await addStudentToRoom(roomId, participant)
    const { deviceId, accessToken } = await loginAppserviceUser(localpart, {
      id,
      name: sessionDeviceName(sessionId),
    })
    await removeStudentDevices(userId, sessionId, group.deviceIds)
    return { userId, deviceId, accessToken }
  } finally {
    group.running--
    if (group.running === 0) overlapping.delete(key)
  }
}

/**
 * Removes a student's devices in a session, except those in `kept`. Best effort: one left behind is
 * removed at the next login or at the end of the session.
 */
export async function removeStudentDevices(
  userId: string,
  sessionId: string,
  kept: ReadonlySet<string> = new Set()
): Promise<void> {
  try {
    const devices = await sessionDevicesOf(userId, sessionId)
    const removed = devices.filter((device) => !kept.has(device))
    await Promise.all(removed.map((device) => deleteDeviceOf(userId, device)))
  } catch (error) {
    logger.warn('Devices of a student left behind', { sessionId, error })
  }
}
