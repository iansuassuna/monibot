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

interface StudentPresenceOptions {
  onLeft: () => void
  onReturned: () => void
  graceMs?: number
}

/**
 * Reports when nobody is left in the call to hear the agent, and when someone is again. Leaving on
 * purpose (hanging up, closing the tab) counts at once; any other disconnection, after the grace.
 * A client that reconnects while its signalling still works also says it left on purpose: that one
 * cannot be told apart, and counts as leaving.
 */
export function watchStudentPresence(
  room: Pick<Room, 'on' | 'remoteParticipants'>,
  { onLeft, onReturned, graceMs = RECONNECT_GRACE_MS }: StudentPresenceOptions
): void {
  let present = true
  let grace: ReturnType<typeof setTimeout> | undefined

  const isStudent = (participant: RemoteParticipant) => participant.kind !== ParticipantKind.AGENT
  const confirmLeft = () => {
    clearTimeout(grace)
    if (!present || [...room.remoteParticipants.values()].some(isStudent)) return
    present = false
    onLeft()
  }

  room.on(RoomEvent.ParticipantDisconnected, (participant) => {
    if (!isStudent(participant)) return
    if (participant.disconnectReason === DisconnectReason.CLIENT_INITIATED) confirmLeft()
    else {
      clearTimeout(grace)
      grace = setTimeout(confirmLeft, graceMs)
    }
  })
  room.on(RoomEvent.ParticipantConnected, (participant) => {
    if (!isStudent(participant) || present) return
    present = true
    onReturned()
  })
}
