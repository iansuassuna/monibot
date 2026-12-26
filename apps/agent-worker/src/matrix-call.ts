import { createHash } from 'node:crypto'
import { createLogger } from '@monibot/logger'
import type { LivekitFocus } from '@monibot/types'
import {
  ClientEvent,
  createClient,
  EventType,
  Filter,
  HttpApiEvent,
  MatrixError,
  type Room,
  SyncState,
} from 'matrix-js-sdk'
import { logger as sdkLogger } from 'matrix-js-sdk/lib/logger'
import {
  type CallMembership,
  type MatrixRTCSession,
  MatrixRTCSessionEvent,
  MembershipManagerEvent,
  type RtcLeftMembershipData,
  type RtcMembershipData,
} from 'matrix-js-sdk/lib/matrixrtc'
import { RoomStickyEventsStore } from 'matrix-js-sdk/lib/models/room-sticky-events'

const logger = createLogger('MatrixCall')

/** How long the homeserver keeps showing a presence to whoever arrives (the maximum of MSC4354). */
const PRESENCE_STICKY_MS = 60 * 60 * 1000
/** How long after the worker dies the homeserver sends the automatic leave. */
const AUTOMATIC_LEAVE_MS = 8_000
const AUTOMATIC_LEAVE_RESTART_MS = 2_500
const PRESENCE_RETRY_MS = 2_000
/** Limit of each request but the sync: one that never ends would hold back every later presence. */
const REQUEST_TIMEOUT_MS = 5_000
/** Limit of each step of a clean leave: an unreachable homeserver must not hold the job's end. */
const LEAVE_TIMEOUT_MS = 3_000
export const MATRIX_START_TIMEOUT_MS = 20_000

export interface MatrixCallCredentials {
  homeserverUrl: string
  userId: string
  /** A device no other client ever used: its encryption keys live only in this process's memory. */
  deviceId: string
  accessToken: string
  roomId: string
}

/** A participant's media key; ours too, from the moment our media must be encrypted with it. */
export interface MediaKey {
  /** LiveKit identity of the participant whose media the key encrypts. */
  participantIdentity: string
  key: Uint8Array
  index: number
}

/** Someone else's presence in the call. The same object is reported on arrival and on departure. */
export interface CallParticipant {
  livekitIdentity: string
  userId: string
  deviceId: string
  /** Homeserver time of the presence event, in epoch milliseconds. */
  presenceAt: number
}

export interface MatrixCallOptions {
  credentials: MatrixCallCredentials
  /**
   * Names this presence, and with the account our LiveKit identity. New to each worker start, so
   * that an automatic leave an earlier one left scheduled cannot remove this one's presence.
   */
  memberId: string
  /** Where MoniBot publishes its media, announced in its presence. */
  transport: LivekitFocus
  /** May be called before `start` resolves, for who is already in the call. */
  onParticipantJoined: (participant: CallParticipant) => void
  /**
   * A participant's Matrix presence ended. A leave encrypted before our device existed cannot be
   * read, so this may never come: LiveKit's departure is the one to rely on.
   */
  onParticipantLeft: (participant: CallParticipant) => void
  onMediaKey: (key: MediaKey) => void
  /** The client stopped working after it had started: called once, and only `stop` is left to do. */
  onFailed: (error: Error) => void
  startTimeoutMs?: number
}

export interface MatrixCall {
  /** Our identity in the LiveKit room; media keys of ours come with it. */
  readonly livekitIdentity: string
  /** Signs in and listens to the room. Rejects when sync or encryption does not work in time. */
  start(): Promise<void>
  /** Announces MoniBot in the call and starts exchanging media keys. */
  join(): Promise<void>
  /** Leaves the call and shuts the client down. Safe at any time, and more than once. */
  stop(): Promise<void>
}

/** MoniBot's Matrix client in an encrypted call (MSC4143): presence, media keys and who else is in. */
export function createMatrixCall({
  credentials: { homeserverUrl, userId, deviceId, accessToken, roomId },
  memberId,
  transport,
  onParticipantJoined,
  onParticipantLeft,
  onMediaKey,
  onFailed,
  startTimeoutMs = MATRIX_START_TIMEOUT_MS,
}: MatrixCallOptions): MatrixCall {
  routeSdkLogs()
  const livekitIdentity = callMemberIdentity(userId, memberId)

  const closed = new AbortController()
  const client = createClient({
    baseUrl: homeserverUrl,
    accessToken,
    userId,
    deviceId,
    disableVoip: true,
    localTimeoutMs: REQUEST_TIMEOUT_MS,
    fetchFn: closableFetch(closed.signal),
  })

  let started = false
  let failed = false
  let stopping: Promise<void> | undefined
  /** Settles once the SDK has finished starting, well or not: only then can it be shut down. */
  let sdkStart: Promise<unknown> = Promise.resolve()
  let lastSyncError: Error | undefined
  let interrupt: ((error: Error) => void) | undefined
  let room: Room | undefined
  let session: MatrixRTCSession | undefined

  const participants = new Map<string, CallParticipant>()
  const knownDevices = new Set<string>()
  /** Devices that arrived after our presence was sent, and so cannot read it. */
  const devicesOwedPresence = new Set<string>()
  let refreshing: Promise<void> | undefined
  /** The scheduled automatic leave was encrypted before the newest device existed. */
  let leaveIsUnreadable = false
  /** A presence was sent without an answer, so the homeserver may still store it. */
  let presenceInDoubt = false

  const fail = (error: Error) => {
    if (stopping || failed) return
    failed = true
    if (interrupt) interrupt(error)
    else onFailed(error)
  }

  /** `work`, cut short by the time limit, by a failure of the client or by `stop`. */
  async function limited(work: Promise<void>, step: string): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const cut = new Promise<never>((_, reject) => {
      interrupt = reject
      timer = setTimeout(
        () =>
          reject(
            new Error(`Matrix client did not ${step} within ${startTimeoutMs} ms`, {
              cause: lastSyncError,
            })
          ),
        startTimeoutMs
      )
    })
    try {
      await Promise.race([work, cut])
    } finally {
      clearTimeout(timer)
      interrupt = undefined
    }
  }

  async function listen(): Promise<void> {
    const synced = new Promise<void>((resolve) => {
      client.on(ClientEvent.Sync, (state, _previous, data) => {
        if (state === SyncState.Prepared) resolve()
        lastSyncError = state === SyncState.Error ? data?.error : undefined
      })
    })
    client.on(HttpApiEvent.SessionLoggedOut, () =>
      fail(new Error('The homeserver refused the Matrix access token'))
    )
    const startSdk = async () => {
      await client.initRustCrypto({ useIndexedDB: false })
      if (stopping) return
      // The account is in the rooms of every open session; this worker only needs its own.
      const filter = Filter.fromJson(userId, '', {
        room: { rooms: [roomId], timeline: { limit: 20 } },
      })
      await client.startClient({ filter })
    }
    const sdkStarting = startSdk()
    sdkStart = sdkStarting.catch(() => undefined)
    await sdkStarting
    await synced
    if (stopping) return

    room = client.getRoom(roomId) ?? undefined
    if (room?.getMyMembership() !== 'join') throw new Error('The account is not in the call room')
    if (!room.hasEncryptionStateEvent()) throw new Error('The call room is not encrypted')
    session = client.matrixRTC.getRoomSession(room)
    session.on(MatrixRTCSessionEvent.MembershipsChanged, updateParticipants)
    session.on(MatrixRTCSessionEvent.EncryptionKeyChanged, (key, index, member, identity) => {
      if (stopping) return
      const isOwn = member.userId === userId && member.deviceId === deviceId
      // For a transport that names both addresses the SDK repeats each key under a legacy identity.
      if (isOwn && identity !== livekitIdentity) return
      onMediaKey({ participantIdentity: identity, key, index })
    })
    session.on(MatrixRTCSessionEvent.MembershipManagerError, (error) =>
      fail(new Error(`Could not keep MoniBot's presence in the call: ${describe(error)}`))
    )
    session.on(MembershipManagerEvent.DelayIdChanged, (delayId) => {
      if (delayId) refreshForNewDevices()
    })
    await session.initialMembershipCalculated
    updateParticipants()
  }

  function updateParticipants(): void {
    if (stopping || !session) return
    // An earlier worker that was killed stays in the call until its automatic leave.
    const others = session.memberships.filter((member) => member.userId !== userId)
    const present = new Map(others.map((member) => [presenceKey(member), member]))
    for (const [key, participant] of participants) {
      if (present.has(key)) continue
      participants.delete(key)
      onParticipantLeft(participant)
    }
    for (const [key, member] of present) {
      if (participants.has(key)) continue
      const participant = {
        livekitIdentity: callMemberIdentity(member.userId, member.memberId),
        userId: member.userId,
        deviceId: member.deviceId,
        presenceAt: member.createdTs(),
      }
      participants.set(key, participant)
      const device = JSON.stringify([member.userId, member.deviceId])
      if (!knownDevices.has(device)) {
        knownDevices.add(device)
        if (session.isJoined()) devicesOwedPresence.add(device)
      }
      onParticipantJoined(participant)
    }
    refreshForNewDevices()
  }

  function ownPresence() {
    const event = room?._unstable_getKeyedStickyEvent(
      userId,
      EventType.RTCMembershipStable,
      memberId
    )
    const content = event?.getContent<RtcMembershipData | RtcLeftMembershipData>()
    return content?.member.membership === 'join' ? content : undefined
  }

  const canResendPresence = () => devicesOwedPresence.size > 0 && ownPresence() !== undefined
  const canRenewLeave = () => leaveIsUnreadable && session?.delayId !== undefined
  const canRefresh = () => !stopping && !failed && (canResendPresence() || canRenewLeave())

  /** Makes our presence, and the leave that ends it, readable by devices that arrived after them. */
  function refreshForNewDevices(): void {
    if (refreshing || !canRefresh()) return
    refreshing = refresh().finally(() => {
      refreshing = undefined
      refreshForNewDevices()
    })
  }

  async function refresh(): Promise<void> {
    while (canRefresh()) {
      try {
        if (canResendPresence()) await resendPresence()
        else await renewAutomaticLeave()
      } catch (error) {
        logger.warn('Could not refresh the presence for a new device', {
          roomId,
          reason: describe(error),
        })
        await pause(PRESENCE_RETRY_MS, closed.signal)
      }
    }
  }

  async function resendPresence(): Promise<void> {
    const content = ownPresence()
    if (!content) return
    const devices = [...devicesOwedPresence]
    presenceInDoubt = true
    await sendPresence({ ...content })
    presenceInDoubt = false
    leaveIsUnreadable = true
    for (const device of devices) devicesOwedPresence.delete(device)
    logger.info('Presence sent again for a new device', { roomId, devices: devices.length })
  }

  /**
   * The automatic leave is encrypted when scheduled, so a device that arrived later could not read
   * it and MoniBot's tile would stay after a crash. Once cancelled, the SDK's next restart does not
   * find it and schedules another. Until then (`AUTOMATIC_LEAVE_RESTART_MS` at most) there is none.
   */
  async function renewAutomaticLeave(): Promise<void> {
    const delayId = session?.delayId
    if (delayId === undefined) return
    try {
      await client._unstable_cancelScheduledDelayedEvent(delayId)
    } catch (error) {
      const isGone =
        error instanceof MatrixError && (error.httpStatus === 404 || error.httpStatus === 409)
      if (!isGone) throw error
    }
    leaveIsUnreadable = false
  }

  async function sendPresence(content: RtcMembershipData | RtcLeftMembershipData): Promise<void> {
    await client._unstable_sendStickyEvent(
      roomId,
      PRESENCE_STICKY_MS,
      null,
      EventType.RTCMembershipStable,
      content
    )
  }

  async function announce(callSession: MatrixRTCSession): Promise<void> {
    const published = new Promise<void>((resolve) => {
      const check = () => {
        if (!ownPresence()) return
        callSession.off(MatrixRTCSessionEvent.MembershipsChanged, check)
        resolve()
      }
      callSession.on(MatrixRTCSessionEvent.MembershipsChanged, check)
    })
    callSession.join({ userId, deviceId, memberId }, [transport], {
      unstableSendStickyEvents: true,
      manageMediaKeys: true,
      callIntent: 'audio',
      delayedLeaveEventDelayMs: AUTOMATIC_LEAVE_MS,
      delayedLeaveEventRestartMs: AUTOMATIC_LEAVE_RESTART_MS,
    })
    await published
  }

  async function leave(callSession: MatrixRTCSession): Promise<void> {
    const sdkIsInCall = callSession.isJoined()
    const confirmed = sdkIsInCall && (await callSession.leave(LEAVE_TIMEOUT_MS))
    // The SDK does not leave once it gave up on our presence, though others may still see it.
    const mustLeaveOurselves = sdkIsInCall ? presenceInDoubt : ownPresence() !== undefined
    if (mustLeaveOurselves) {
      const leaving = sendPresence({
        slot_id: callSession.slotId,
        member: { id: memberId, membership: 'leave' },
        msc4354_sticky_key: memberId,
      }).catch((error) =>
        logger.warn('Could not leave the call', { roomId, reason: describe(error) })
      )
      await Promise.race([leaving, pause(LEAVE_TIMEOUT_MS)])
    } else if (sdkIsInCall && !confirmed) {
      logger.warn('Left the call without confirmation from the homeserver', { roomId })
    }
  }

  async function shutDown(): Promise<void> {
    interrupt?.(new Error('The Matrix client was stopped'))
    // A presence still on its way would otherwise land after the leave and undo it.
    if (refreshing) await Promise.race([refreshing, pause(LEAVE_TIMEOUT_MS)])
    if (session) await leave(session)
    closed.abort(new Error('The Matrix client was stopped'))
    // `stopClient` during the start would be undone by what is left of it.
    await sdkStart
    client.stopClient()
    client.removeAllListeners()
    const stickyEvents: unknown = room && Reflect.get(room, 'stickyEvents')
    // The SDK never clears its expiry timer, of up to an hour.
    if (stickyEvents instanceof RoomStickyEventsStore) stickyEvents.clear()
  }

  const stop = () => {
    stopping ??= Promise.resolve().then(shutDown)
    return stopping
  }

  return {
    livekitIdentity,
    async start() {
      if (started || stopping) throw new Error('A Matrix client starts only once')
      started = true
      const startedAt = performance.now()
      try {
        await limited(listen(), 'start')
      } catch (error) {
        void stop()
        throw error
      }
      logger.info('Listening to the call room', {
        roomId,
        startMs: Math.round(performance.now() - startedAt),
      })
    },
    async join() {
      if (!session || stopping) throw new Error('The Matrix client is not running')
      if (session.isJoined()) throw new Error('MoniBot is already in the call')
      await limited(announce(session), 'join the call')
      logger.info('MoniBot joined the call', { roomId })
    },
    stop,
  }
}

/** LiveKit identity of a call member (MSC4195), as Element Call and lk-jwt-service derive it. */
export function callMemberIdentity(userId: string, memberId: string): string {
  return createHash('sha256')
    .update(JSON.stringify([userId, memberId]))
    .digest('base64')
    .replace(/=+$/, '')
}

function presenceKey({ userId, deviceId, memberId }: CallMembership): string {
  return JSON.stringify([userId, deviceId, memberId])
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal?.addEventListener('abort', done)
  })
}

/**
 * `fetch` that a closed client can no longer use. It answers 403 instead of failing: the SDK retries
 * failed connections, some of them at once and for ever, but gives up when it is refused.
 */
function closableFetch(closed: AbortSignal): typeof fetch {
  const refusal = () => Response.json({ errcode: 'M_FORBIDDEN', error: 'Closed' }, { status: 403 })
  const request = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (closed.aborted) return refusal()
    const signal = init?.signal ? AbortSignal.any([init.signal, closed]) : closed
    try {
      return await fetch(input, { ...init, signal })
    } catch (error) {
      if (closed.aborted) return refusal()
      throw error
    }
  }
  return Object.assign(request, { preconnect: fetch.preconnect })
}

/** Text safe to log: addresses carry room, user and delay ids, and objects may carry keys. */
function describe(value: unknown): string {
  const text = value instanceof Error ? `${value.name}: ${value.message}` : value
  return typeof text === 'string' ? text.replace(/https?:\/\/\S+/g, '[url]') : `[${typeof value}]`
}

const ignore = () => undefined

/** How the SDK words, in warnings only, that a media key was not sent to a device. */
const UNDELIVERED_KEY =
  /Failed to send m\.rtc\.encryption_key|encryptToDeviceMessages: unknown device/

/**
 * Sends the SDK's logs to our logger, as text only. By default it writes everything to the console,
 * down to the contents of presence events. Its warnings are routine (a presence sent before our
 * device existed cannot be decrypted), except when a media key did not reach a device: the SDK does
 * not send it again, and that participant hears nothing. Most of its errors are retried or come
 * from shutting down, and the ones that end the call reach `onFailed`.
 */
function routeSdkLogs(): void {
  const sdk = createLogger('MatrixSdk')
  const text = (parts: unknown[]) => parts.map(describe).join(' ')
  const routed = {
    trace: ignore,
    debug: ignore,
    info: ignore,
    log: ignore,
    warn: (...parts: unknown[]) => {
      const message = text(parts)
      if (UNDELIVERED_KEY.test(message)) sdk.warn(message)
      else sdk.debug(message)
    },
    error: (...parts: unknown[]) => sdk.warn(text(parts)),
    getChild: () => sdkLogger,
  }
  // Created when the SDK is imported, before anything here could run.
  Object.assign(sdkLogger.getChild('RoomStickyEvents'), routed)
  Object.assign(sdkLogger, routed)
}
