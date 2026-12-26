import { HttpError } from './http-error'

/** Session teardown may have finished before the parallel device login did. */
export async function finishEncryptedEntry<T extends { userId: string }>(
  login: Promise<T>,
  dispatch: Promise<unknown>,
  ended: () => Promise<boolean>,
  removeDevices: (userId: string) => Promise<void>
): Promise<T> {
  const [device, agent] = await Promise.allSettled([login, dispatch])
  if (device.status === 'rejected') throw device.reason
  if (await ended()) {
    await removeDevices(device.value.userId)
    throw new HttpError(409, 'CONFLICT', 'Tutoring session has ended')
  }
  if (agent.status === 'rejected') throw agent.reason
  return device.value
}
