import { createLogger } from '@monibot/logger'
import { AGENT_DISPLAY_NAME, type AgentCallCredentials } from '@monibot/types'
import { env } from '../env'
import { callAccountUserId, newSessionDeviceId, sessionDeviceName } from '../lib/matrix-rtc'
import {
  deleteDeviceOf,
  ensureDisplayName,
  inviteToRoom,
  joinRoomAs,
  loginAppserviceUser,
  registerAppserviceUser,
  sessionDevicesOf,
} from './matrix-client.service'

const logger = createLogger('CallAccount')

/**
 * MoniBot's account in encrypted calls. Every session shares it, so what belongs to one session is
 * its devices, told apart by name (`sessionDeviceName`).
 */
const userId = callAccountUserId(env.MATRIX_BOT_USER_ID)
const localpart = userId.slice(1, userId.indexOf(':'))

/** Creates the account on first use. */
export async function registerCallAccount(): Promise<void> {
  await registerAppserviceUser(localpart)
  await ensureDisplayName(AGENT_DISPLAY_NAME, userId)
}

export async function addCallAccountToRoom(roomId: string): Promise<void> {
  await inviteToRoom(roomId, userId)
  await joinRoomAs(roomId, userId)
}

/** The login in progress per session. */
const logins = new Map<string, Promise<unknown>>()

/**
 * Logs the account in on a new device for the session and removes the session's older ones: messages
 * would go on being encrypted for them too.
 */
export function loginCallAccount(
  sessionId: string
): Promise<Pick<AgentCallCredentials, 'userId' | 'deviceId' | 'accessToken'>> {
  // One at a time: two at once would each take the other's new device for an old one.
  const previous = logins.get(sessionId) ?? Promise.resolve()
  const replace = () => replaceSessionDevice(sessionId)
  const login = previous.then(replace, replace)
  logins.set(sessionId, login)
  const forget = () => {
    if (logins.get(sessionId) === login) logins.delete(sessionId)
  }
  login.then(forget, forget)
  return login
}

async function replaceSessionDevice(sessionId: string) {
  const older = await sessionDevicesOf(userId, sessionId)
  const { deviceId, accessToken } = await loginAppserviceUser(localpart, {
    id: newSessionDeviceId(sessionId),
    name: sessionDeviceName(sessionId),
  })
  await removeDevices(sessionId, older)
  logger.info('Call account logged in', { sessionId, olderDevices: older.length })
  return { userId, deviceId, accessToken }
}

/**
 * Deletes devices, which invalidates their logins. One that cannot be deleted neither keeps the
 * others nor costs the worker its new login: the session's next login or end tries again.
 */
async function removeDevices(sessionId: string, devices: string[]): Promise<void> {
  const removals = await Promise.allSettled(devices.map((device) => deleteDeviceOf(userId, device)))
  const failed = removals.filter(({ status }) => status === 'rejected').length
  if (failed > 0) logger.warn('Call logins left behind', { sessionId, devices: failed })
}

/**
 * Revokes the session's logins. Best effort: ending a session must not fail because Matrix is down,
 * and ending it again tries again.
 */
export async function revokeCallAccount(sessionId: string): Promise<void> {
  try {
    await removeDevices(sessionId, await sessionDevicesOf(userId, sessionId))
  } catch (error) {
    logger.warn('Could not revoke the call logins of an ended session', { sessionId, error })
  }
}
