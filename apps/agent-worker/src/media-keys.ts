import { ConnectionState, type Room, RoomEvent } from '@livekit/rtc-node'
import { createLogger } from '@monibot/logger'

const logger = createLogger('MediaKeys')

/** MatrixRTC numbers a participant's keys from 0 to 255 and then starts again. */
const KEY_INDEX_COUNT = 256

/**
 * How many of those LiveKit's native library can hold. In rtc-node 1.1.0 it is one short: key 255
 * takes the place of key 0, and using index 255 aborts the process, even with a ring of 256.
 */
export const MEDIA_KEY_RING_SIZE = 255

/** One participant's media key, as MatrixRTC delivers it. */
export interface MediaKey {
  /** The LiveKit identity of whoever encrypts with this key. */
  participantIdentity: string
  key: Uint8Array
  index: number
}

/** Whether `index` comes before `current`, in a numbering that restarts after the last one. */
function isOlder(index: number, current: number): boolean {
  const behind = (current - index + KEY_INDEX_COUNT) % KEY_INDEX_COUNT
  return behind > 0 && behind < KEY_INDEX_COUNT / 2
}

/**
 * Keeps `room`, connected with `perParticipantE2eeOptions`, using the keys of the call: everyone
 * else's to decrypt, and our newest one to encrypt all our tracks and data.
 *
 * Call it before connecting. Keys may arrive at any time and in any order, even before the room
 * is connected or their owner is in it. One call covers one `ownIdentity`: joining again numbers
 * our keys from 0, which here would look like old keys.
 *
 * A key LiveKit cannot hold is left out: ours leaves the previous one in use, and whoever sent
 * theirs is not heard until their next key.
 *
 * Needs `patches/@livekit%2Frtc-node@1.1.0.patch` (livekit/node-sdks#768): without it the SDK
 * cannot set a participant's key nor change a track's key index.
 *
 * @returns function to call with each key received, ours included.
 */
export function applyMediaKeys(room: Room, ownIdentity: string): (mediaKey: MediaKey) => void {
  const waiting: MediaKey[] = []
  let own: MediaKey | undefined

  const setKey = ({ participantIdentity, key, index }: MediaKey) =>
    // biome-ignore lint/complexity/useLiteralKeys: private in the SDK's types, with no public way to reach it
    room.e2eeManager?.['keyProvider'].setKey(participantIdentity, key, index)

  const useOwnKeyOnTracks = () => {
    if (!own) return
    for (const cryptor of room.e2eeManager?.frameCryptors() ?? [])
      if (cryptor.participantIdentity === ownIdentity) cryptor.setKeyIndex(own.index)
  }

  const apply = (mediaKey: MediaKey) => {
    const { participantIdentity, index } = mediaKey
    const isOwn = participantIdentity === ownIdentity
    if (isOwn && own && isOlder(index, own.index)) return
    try {
      setKey(mediaKey)
      if (isOwn) {
        own = mediaKey
        useOwnKeyOnTracks()
      }
      // LiveKit encrypts data with the index of the last key set, whoever's it is.
      else if (own) setKey(own)
    } catch (error) {
      logger.error('Media key not applied', { participantIdentity, index, error })
    }
  }

  room.on(RoomEvent.ConnectionStateChanged, (state) => {
    if (state !== ConnectionState.CONN_CONNECTED) return
    if (!room.e2eeManager) logger.error('Room connected without encryption: media keys unused')
    for (const mediaKey of waiting.splice(0)) apply(mediaKey)
  })
  // A new track, or one that a reconnection publishes again, starts at index 0.
  room.on(RoomEvent.LocalTrackPublished, useOwnKeyOnTracks)
  room.on(RoomEvent.LocalTrackRepublished, useOwnKeyOnTracks)

  return (mediaKey) => {
    const { participantIdentity, index } = mediaKey
    // The native library does not refuse these: it writes over another key.
    if (!Number.isInteger(index) || index < 0 || index >= MEDIA_KEY_RING_SIZE)
      logger.error('Media key with an index LiveKit cannot hold', { participantIdentity, index })
    else if (room.e2eeManager) apply(mediaKey)
    else waiting.push(mediaKey)
  }
}
