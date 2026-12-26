import {
  AudioStream,
  type E2EEOptions,
  EncryptionType,
  ParticipantKind,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
  type Room,
  RoomEvent,
  TrackKind,
} from '@livekit/rtc-node'
import { createLogger } from '@monibot/logger'
import { DecryptionWatchdog } from './decryption-watchdog'
import { MEDIA_KEY_RING_SIZE } from './media-keys'

const logger = createLogger('E2ee')

/** Silence long enough to rule out a pause between words, short enough to flag a bad key early. */
const DECRYPTION_SILENCE_WINDOW_MS = 5000

/**
 * Element Call's shared-key mode (livekit-client `ExternalE2EEKeyProvider`): the call link's
 * `password` as UTF-8 key material, PBKDF2 with salt `LKFrameEncryptionKey`, AES-GCM frames.
 * These match rtc-node's defaults, which rtc-node 1.1.0 does not export, so they are spelled out;
 * verified against Element Call in both directions.
 */
export function sharedKeyE2eeOptions(sharedKey: string): E2EEOptions {
  return {
    keyProviderOptions: {
      sharedKey: new TextEncoder().encode(sharedKey),
      ratchetSalt: new TextEncoder().encode('LKFrameEncryptionKey'),
      ratchetWindowSize: 16,
      failureTolerance: -1,
      keyRingSize: 16,
      // KeyDerivationFunction.PBKDF2 (enum lives in @livekit/rtc-ffi-bindings, not a direct dependency).
      keyDerivationFunction: 0,
    },
    encryptionType: EncryptionType.GCM,
  }
}

/**
 * Element Call's per-participant mode (`matrix_2_0` in an encrypted room): no key at connection,
 * each participant's arrives later (`applyMediaKeys`). HKDF and the ratchet window are Element
 * Call's own values, verified against it; its key ring has 256 places, one more than ours can.
 */
export function perParticipantE2eeOptions(): E2EEOptions {
  return {
    keyProviderOptions: {
      ratchetSalt: new TextEncoder().encode('LKFrameEncryptionKey'),
      ratchetWindowSize: 10,
      failureTolerance: -1,
      keyRingSize: MEDIA_KEY_RING_SIZE,
      // KeyDerivationFunction.HKDF
      keyDerivationFunction: 1,
    },
    encryptionType: EncryptionType.GCM,
  }
}

/**
 * Makes `room` encrypt its data channel along with its media. `JobContext.connect` only fills the
 * deprecated `e2ee` option, which leaves data readable by the LiveKit server, and the SDK
 * publishes the conversation's transcripts there. They are not turned off instead because the SDK
 * derives what the student actually heard of an interrupted answer from that same output.
 */
export function encryptRoomData(room: Room): void {
  const connect = room.connect.bind(room)
  room.connect = (url, token, options) =>
    connect(
      url,
      token,
      options && { ...options, e2ee: undefined, encryption: options.encryption ?? options.e2ee }
    )
}

async function watchTrack(
  track: RemoteTrack,
  publication: RemoteTrackPublication,
  hasKey: () => boolean,
  context: { sessionId: string }
) {
  const watchdog = new DecryptionWatchdog({ windowMs: DECRYPTION_SILENCE_WINDOW_MS })
  for await (const frame of new AudioStream(track)) {
    const verdict = watchdog.observe({
      samples: frame.data,
      atMs: Date.now(),
      muted: publication.muted ?? false,
      hasKey: hasKey(),
    })
    if (verdict === 'suspected') {
      logger.error('Student audio is digital silence on an unmuted track: E2EE key mismatch?', {
        ...context,
        silenceMs: DECRYPTION_SILENCE_WINDOW_MS,
      })
    } else if (verdict === 'key_missing') {
      logger.error('Student cannot be heard: their media key has not arrived', {
        ...context,
        silenceMs: DECRYPTION_SILENCE_WINDOW_MS,
      })
    } else if (verdict === 'recovered') {
      logger.info('Student audio decodes again', context)
    }
  }
}

/**
 * Watches every student audio track for the only symptom of a failed decryption (LiveKit raises
 * no event): sustained digital silence while unmuted. Logs, never interrupts the session.
 * `hasKey` tells whether a participant's own media key arrived; with a shared password all have it.
 */
export function watchStudentAudioDecryption(
  room: Room,
  context: { sessionId: string },
  hasKey: (participantIdentity: string) => boolean = () => true
): void {
  room.on(
    RoomEvent.TrackSubscribed,
    (track: RemoteTrack, publication: RemoteTrackPublication, participant: RemoteParticipant) => {
      if (track.kind !== TrackKind.KIND_AUDIO || participant.kind === ParticipantKind.AGENT) return
      void watchTrack(track, publication, () => hasKey(participant.identity), context).catch(
        (error: unknown) => logger.warn('Decryption watchdog stopped', { ...context, error })
      )
    }
  )
}
