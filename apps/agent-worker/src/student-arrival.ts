/** Longest MoniBot waits in an empty call. LiveKit closes an agent-only room after 5 minutes. */
export const NO_STUDENT_TIMEOUT_MS = 3 * 60_000

/**
 * What the MatrixRTC SDK allows a new key to reach everyone before using it. It uses the first one
 * at once, while still sending it, so the greeting has to wait on its own.
 */
const KEY_DELIVERY_MS = 1_000

/** A newcomer finding a key at least this old is given a new one, used only `KEY_DELIVERY_MS` later. */
const KEY_ROTATION_AGE_MS = 10_000

/** How long a student may be in the call without being able to hear MoniBot before it is logged. */
const INAUDIBLE_TIMEOUT_MS = 10_000

/** What was still missing for the student to hear MoniBot. */
export interface Inaudible {
  studentPresence: boolean
  ownKey: boolean
}

interface StudentArrivalOptions {
  /** A student is here, by Matrix or by LiveKit: time to announce MoniBot. Called once. */
  onArrived: () => void
  /** The student can hear MoniBot from now on. Called once. */
  onAudible: () => void
  /** Nobody arrived in time. */
  onNobodyCame: () => void
  /** A student has been in the call for a while, still unable to hear MoniBot. */
  onStillInaudible: (known: Inaudible) => void
  noStudentTimeoutMs?: number
  keyDeliveryMs?: number
  keyRotationAgeMs?: number
  inaudibleTimeoutMs?: number
}

export interface StudentArrival {
  /** MoniBot is ready for the student. What was reported before counts from here. */
  start(): void
  /** A student's Matrix presence was read: only then is our media key sent to them. */
  onPresence(livekitIdentity: string): void
  /** The newest student in the LiveKit room, if any. A reloaded page is another one. */
  onInRoom(livekitIdentity: string | undefined): void
  /** A media key of ours is now in use, the first or a new one. */
  onOwnKey(): void
  stop(): void
}

/**
 * Follows a student into an encrypted call, whose signs come in any order. After a restart in
 * mid-call only LiveKit shows the student: their page sends the Matrix presence again once it sees
 * MoniBot's, so either sign has to be enough to announce it.
 */
export function awaitStudent({
  onArrived,
  onAudible,
  onNobodyCame,
  onStillInaudible,
  noStudentTimeoutMs = NO_STUDENT_TIMEOUT_MS,
  keyDeliveryMs = KEY_DELIVERY_MS,
  keyRotationAgeMs = KEY_ROTATION_AGE_MS,
  inaudibleTimeoutMs = INAUDIBLE_TIMEOUT_MS,
}: StudentArrivalOptions): StudentArrival {
  let started = false
  let finished = false
  let arrived = false
  let ownKeyAt: number | undefined
  let inRoom: string | undefined
  const haveKey = new Set<string>()
  /** Students known by their presence, until they have our key. */
  const deliveries = new Map<string, ReturnType<typeof setTimeout> | undefined>()
  let emptyCall: ReturnType<typeof setTimeout> | undefined
  let inaudible: ReturnType<typeof setTimeout> | undefined

  const stop = () => {
    finished = true
    clearTimeout(emptyCall)
    clearTimeout(inaudible)
    for (const delivery of deliveries.values()) clearTimeout(delivery)
  }

  const update = () => {
    if (!started || finished) return
    if (!arrived && (inRoom !== undefined || deliveries.size > 0)) {
      arrived = true
      clearTimeout(emptyCall)
      onArrived()
    }
    if (inRoom === undefined || !haveKey.has(inRoom)) return
    stop()
    onAudible()
  }

  const deliverKey = (student: string, afterMs: number) => {
    clearTimeout(deliveries.get(student))
    const delivered = () => {
      haveKey.add(student)
      update()
    }
    deliveries.set(student, setTimeout(delivered, afterMs))
  }

  return {
    start() {
      if (started || finished) return
      started = true
      emptyCall = setTimeout(() => {
        stop()
        onNobodyCame()
      }, noStudentTimeoutMs)
      update()
    },
    onPresence(student) {
      if (finished || haveKey.has(student)) return
      if (ownKeyAt === undefined) deliveries.set(student, undefined)
      else {
        const isRotationDue = Date.now() - ownKeyAt + keyDeliveryMs >= keyRotationAgeMs
        // `onOwnKey` normally cuts the longer wait short.
        deliverKey(student, isRotationDue ? 3 * keyDeliveryMs : keyDeliveryMs)
      }
      update()
    },
    onInRoom(student) {
      if (finished || student === inRoom) return
      inRoom = student
      clearTimeout(inaudible)
      if (student !== undefined)
        inaudible = setTimeout(
          () =>
            onStillInaudible({
              studentPresence: deliveries.has(student),
              ownKey: ownKeyAt !== undefined,
            }),
          inaudibleTimeoutMs
        )
      update()
    },
    onOwnKey() {
      if (finished) return
      ownKeyAt = Date.now()
      for (const student of deliveries.keys())
        if (!haveKey.has(student)) deliverKey(student, keyDeliveryMs)
    },
    stop,
  }
}
