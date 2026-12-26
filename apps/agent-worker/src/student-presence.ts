import {
  DisconnectReason,
  ParticipantKind,
  type RemoteParticipant,
  type Room,
  RoomEvent,
} from '@livekit/rtc-node'

/**
 * How long a student who dropped out has to come back before counting as gone: a full reconnection
 * of LiveKit's client leaves and rejoins within a second or so.
 */
export const RECONNECT_GRACE_MS = 2_000

const isStudent = (participant: RemoteParticipant) => participant.kind !== ParticipantKind.AGENT
const joinedAt = ({ info }: RemoteParticipant) => Number(info.joinedAt ?? 0)

/** The student who entered the call last. */
export function newestStudent(room: Pick<Room, 'remoteParticipants'>) {
  return [...room.remoteParticipants.values()]
    .filter(isStudent)
    .sort((a, b) => joinedAt(a) - joinedAt(b))
    .at(-1)
}

interface StudentPresenceOptions {
  /** Hear this student from now on. */
  follow: (identity: string) => void
  /** Whether the student followed has started to speak and not finished. */
  isSpeaking: () => boolean
  onLeft: () => void
  onReturned: () => void
  graceMs?: number
}

/**
 * Follows the newest student in the call, and reports when nobody is left to hear the agent, and
 * when someone is again. A page reload can bring the student back with another identity, before or
 * after the old one leaves; only the identity followed counts as the student leaving.
 *
 * Leaving on purpose (hanging up, closing the tab) counts at once; any other disconnection, after
 * the grace. A client that reconnects while its signalling still works also says it left on
 * purpose: that one cannot be told apart, and counts as leaving.
 */
export function watchStudentPresence(
  room: Pick<Room, 'on' | 'remoteParticipants'>,
  { follow, isSpeaking, onLeft, onReturned, graceMs = RECONNECT_GRACE_MS }: StudentPresenceOptions
): void {
  let present = true
  let followed: string | undefined
  let grace: ReturnType<typeof setTimeout> | undefined

  const switchTo = (identity: string) => {
    if (identity === followed) return
    followed = identity
    follow(identity)
    if (!present || !isSpeaking()) return
    // The end of that speech was never heard: joined to what comes next, it would be measured
    // from the wrong instant. It is dropped as when the student leaves and returns.
    onLeft()
    onReturned()
  }
  const settleDeparture = () => {
    clearTimeout(grace)
    if (followed !== undefined && room.remoteParticipants.has(followed)) return
    const remaining = newestStudent(room)
    if (remaining) switchTo(remaining.identity)
    else if (present) {
      present = false
      onLeft()
    }
  }

  room.on(RoomEvent.ParticipantDisconnected, (participant) => {
    if (participant.identity !== followed) return
    if (participant.disconnectReason === DisconnectReason.CLIENT_INITIATED) settleDeparture()
    else {
      clearTimeout(grace)
      grace = setTimeout(settleDeparture, graceMs)
    }
  })
  room.on(RoomEvent.ParticipantConnected, (participant) => {
    if (!isStudent(participant)) return
    switchTo(participant.identity)
    if (present) return
    present = true
    onReturned()
  })
  const alreadyIn = newestStudent(room)
  if (alreadyIn) switchTo(alreadyIn.identity)
}
