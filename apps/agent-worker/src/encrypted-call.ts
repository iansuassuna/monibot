import { randomUUID } from 'node:crypto'
import type { JobContext } from '@livekit/agents'
import { RoomEvent } from '@livekit/rtc-node'
import { createLogger } from '@monibot/logger'
import type { StudentArrival } from '@monibot/types'
import { fetchCallCredentials, sendStudentArrival } from './api-client'
import { encryptRoomData, perParticipantE2eeOptions, watchStudentAudioDecryption } from './e2ee'
import {
  type CallParticipant,
  callMemberIdentity,
  createMatrixCall,
  type MatrixCall,
  type MediaKey,
} from './matrix-call'
import { applyMediaKeys } from './media-keys'
import { awaitStudent } from './student-arrival'
import { newestStudent } from './student-presence'
import { TelemetryReporter } from './telemetry-reporter'

const logger = createLogger('EncryptedCall')

/** Carries the `member.id` from the process that accepts the job to the one that runs it. */
const MEMBER_ID_ATTRIBUTE = 'monibot.member_id'

/** Pause before another round of attempts to tell the API that the student arrived. */
const ARRIVAL_RETRY_MS = 10_000

/** A LiveKit identity new to this job, with what `openEncryptedCall` needs to announce it. */
export function newCallIdentity(callAccountUserId: string) {
  const memberId = randomUUID()
  return {
    identity: callMemberIdentity(callAccountUserId, memberId),
    attributes: { [MEMBER_ID_ATTRIBUTE]: memberId },
  }
}

export interface EncryptedCall {
  /** Connects to LiveKit, while the Matrix client starts on its own (see `listening`). */
  connect(): Promise<void>
  /** Resolves once MoniBot reads the call room, and so any student who enters it. */
  listening(): Promise<void>
  /**
   * From here on MoniBot announces itself to the student who arrives, and `onAudible` runs, once,
   * when that student can hear it. Without a student the job ends.
   */
  awaitStudent(onAudible: () => void): void
}

/**
 * MoniBot's side of a call in an encrypted room, where each participant has their own media key.
 * The API cannot read who enters such a room, so MoniBot listens before the student does.
 */
export function openEncryptedCall(
  ctx: JobContext,
  { sessionId, noStudentTimeoutMs }: { sessionId: string; noStudentTimeoutMs?: number }
): EncryptedCall {
  const { identity, attributes } = ctx.info.acceptArguments
  const memberId = attributes?.[MEMBER_ID_ATTRIBUTE]
  if (!memberId) throw new Error('The job was accepted without a call member id')

  // Asked for right away: it is the slowest of what the student waits for.
  const login = fetchCallCredentials(sessionId)
  login.catch(() => undefined)

  let matrix: MatrixCall | undefined
  let listening: Promise<void> | undefined
  let ending = false
  let greet = () => {}
  const keyOwners = new Set<string>()

  const endJob = (error: unknown) => {
    if (ending) return
    ending = true
    logger.error('The Matrix side of the call failed; ending the job', { sessionId, error })
    ctx.shutdown('matrix client failed')
  }

  const student = awaitStudent({
    noStudentTimeoutMs,
    onArrived: () => void matrix?.join().catch(endJob),
    onAudible: () => {
      try {
        greet()
      } catch (error) {
        // The voice session closes before the job does.
        logger.debug('No voice session to greet with', { sessionId, error })
      }
    },
    onNobodyCame: () => {
      logger.info('No student arrived; leaving the call', { sessionId })
      ctx.shutdown('no student arrived')
    },
    onStillInaudible: (known) =>
      logger.error('The student is in the call and cannot hear MoniBot yet', {
        sessionId,
        ...known,
      }),
  })

  const arrivals = new TelemetryReporter(
    (arrival: StudentArrival) => sendStudentArrival(sessionId, arrival),
    {
      onDropped: (_arrival, error) =>
        logger.error('Student arrival rejected by the API', {
          sessionId,
          status: error.status,
          error,
        }),
      onStillPending: (_arrival, error) => {
        logger.error('Student arrival not recorded yet', { sessionId, error })
        if (!ending) setTimeout(() => void arrivals.flush(), ARRIVAL_RETRY_MS)
      },
    }
  )
  const reported = new Set<string>()
  const onParticipantJoined = ({ livekitIdentity, userId, presenceAt }: CallParticipant) => {
    if (!reported.has(userId)) {
      reported.add(userId)
      arrivals.report({ matrixUserId: userId, joinedAt: new Date(presenceAt).toISOString() })
    }
    student.onPresence(livekitIdentity)
  }

  const startMatrix = async (applyKey: (mediaKey: MediaKey) => void) => {
    const { transport, ...credentials } = await login
    if (ending) throw new Error('The job ended before the Matrix client started')
    matrix = createMatrixCall({
      credentials,
      memberId,
      transport,
      onParticipantJoined,
      // LiveKit's departure is the one that counts (`watchStudentPresence`).
      onParticipantLeft: () => {},
      onMediaKey: (mediaKey) => {
        applyKey(mediaKey)
        keyOwners.add(mediaKey.participantIdentity)
        if (mediaKey.participantIdentity === identity) student.onOwnKey()
      },
      onFailed: endJob,
    })
    // Element Call would hide MoniBot, and its media keys would belong to nobody in the room.
    if (matrix.livekitIdentity !== identity)
      throw new Error(
        "The call login is not of the account in the dispatch: identities don't match"
      )
    await matrix.start()
  }

  ctx.addShutdownCallback(async () => {
    ending = true
    student.stop()
    await Promise.all([matrix?.stop(), arrivals.flush()])
  })

  const watchRoom = () => {
    const update = () => student.onInRoom(newestStudent(ctx.room)?.identity)
    ctx.room.on(RoomEvent.ParticipantConnected, update)
    ctx.room.on(RoomEvent.ParticipantDisconnected, update)
    update()
  }

  return {
    async connect() {
      watchStudentAudioDecryption(ctx.room, { sessionId }, (owner) => keyOwners.has(owner))
      encryptRoomData(ctx.room)
      listening = startMatrix(applyMediaKeys(ctx.room, identity))
      // It is awaited later, in `listening`.
      listening.catch(() => undefined)
      await ctx.connect(perParticipantE2eeOptions())
      watchRoom()
    },
    async listening() {
      await listening
    },
    awaitStudent(onAudible) {
      greet = onAudible
      student.start()
    },
  }
}
