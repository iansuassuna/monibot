import { describe, expect, test } from 'bun:test'
import { EventEmitter } from 'node:events'
import {
  DisconnectReason,
  ParticipantKind,
  type RemoteParticipant,
  type Room,
  RoomEvent,
} from '@livekit/rtc-node'
import { watchStudentPresence } from './student-presence'

const GRACE_MS = 20

function createCall(alreadyIn: string[] = []) {
  const remoteParticipants = new Map<string, RemoteParticipant>()
  const room = Object.assign(new EventEmitter(), { remoteParticipants }) as unknown as Room
  const seen: string[] = []
  const followed: string[] = []
  const student = { isSpeaking: false }
  let clock = 0n
  const participant = (identity: string, kind: ParticipantKind, reason?: DisconnectReason) =>
    ({ identity, kind, disconnectReason: reason, info: { joinedAt: clock++ } }) as RemoteParticipant
  for (const identity of alreadyIn)
    remoteParticipants.set(identity, participant(identity, ParticipantKind.STANDARD))
  // LiveKit lists who is already in the call in no useful order.
  const listed = [...remoteParticipants].reverse()
  remoteParticipants.clear()
  for (const [identity, present] of listed) remoteParticipants.set(identity, present)
  watchStudentPresence(room, {
    follow: (identity) => followed.push(identity),
    isSpeaking: () => student.isSpeaking,
    onLeft: () => seen.push('left'),
    onReturned: () => seen.push('returned'),
    graceMs: GRACE_MS,
  })
  return {
    seen,
    followed,
    student,
    join(identity: string, kind = ParticipantKind.STANDARD) {
      const joined = participant(identity, kind)
      remoteParticipants.set(identity, joined)
      room.emit(RoomEvent.ParticipantConnected, joined)
    },
    leave(identity: string, reason: DisconnectReason, kind = ParticipantKind.STANDARD) {
      remoteParticipants.delete(identity)
      room.emit(RoomEvent.ParticipantDisconnected, participant(identity, kind, reason))
    },
  }
}

const graceOver = () => new Promise((resolve) => setTimeout(resolve, GRACE_MS * 3))

describe('watchStudentPresence', () => {
  test('a student who hangs up is gone at once, and can come back', () => {
    const call = createCall()
    call.join('aluno')
    call.leave('aluno', DisconnectReason.CLIENT_INITIATED)
    expect(call.seen).toEqual(['left'])
    call.join('aluno')
    expect(call.seen).toEqual(['left', 'returned'])
  })

  test('a full reconnection does not count as leaving', async () => {
    const call = createCall()
    call.join('aluno')
    call.leave('aluno', DisconnectReason.UNKNOWN_REASON)
    call.join('aluno')
    await graceOver()
    expect(call.seen).toEqual([])
  })

  test('a lost connection counts once the grace is over', async () => {
    const call = createCall()
    call.join('aluno')
    call.leave('aluno', DisconnectReason.UNKNOWN_REASON)
    expect(call.seen).toEqual([])
    await graceOver()
    expect(call.seen).toEqual(['left'])
  })

  test('the agent keeps talking while anyone else is listening, but not to another agent', () => {
    const call = createCall()
    call.join('aluno')
    call.join('outro')
    call.join('agente', ParticipantKind.AGENT)
    call.leave('aluno', DisconnectReason.CLIENT_INITIATED)
    expect(call.seen).toEqual([])
    call.leave('outro', DisconnectReason.CLIENT_INITIATED)
    expect(call.seen).toEqual(['left'])
  })

  test('a reload is followed, and the old identity leaving late is not the student leaving', async () => {
    const call = createCall()
    call.join('antes')
    call.join('depois')
    expect(call.followed).toEqual(['antes', 'depois'])
    call.leave('antes', DisconnectReason.CLIENT_INITIATED)
    await graceOver()
    expect(call.followed).toEqual(['antes', 'depois'])
    expect(call.seen).toEqual([])
    call.leave('depois', DisconnectReason.CLIENT_INITIATED)
    expect(call.seen).toEqual(['left'])
  })

  test('the old identity leaving does not cut short the grace of the new one', async () => {
    const call = createCall()
    call.join('antes')
    call.join('depois')
    call.leave('depois', DisconnectReason.UNKNOWN_REASON)
    call.leave('antes', DisconnectReason.CLIENT_INITIATED)
    expect(call.seen).toEqual([])
    call.join('depois')
    await graceOver()
    expect(call.seen).toEqual([])
    expect(call.followed).toEqual(['antes', 'depois'])
  })

  test('a new identity within the grace of a lost connection is the student coming back', async () => {
    const call = createCall()
    call.join('antes')
    call.leave('antes', DisconnectReason.UNKNOWN_REASON)
    call.join('depois')
    await graceOver()
    expect(call.followed).toEqual(['antes', 'depois'])
    expect(call.seen).toEqual([])
  })

  test('after everyone left, someone new is followed before the return is reported', () => {
    const call = createCall()
    call.join('antes')
    // The speech cut off by leaving never ends by itself.
    call.student.isSpeaking = true
    call.leave('antes', DisconnectReason.CLIENT_INITIATED)
    call.join('depois')
    expect(call.followed).toEqual(['antes', 'depois'])
    expect(call.seen).toEqual(['left', 'returned'])
  })

  test('speech cut off by a reload is dropped, not joined to what the new identity says', () => {
    const call = createCall()
    call.join('antes')
    call.student.isSpeaking = true
    call.join('depois')
    expect(call.followed).toEqual(['antes', 'depois'])
    expect(call.seen).toEqual(['left', 'returned'])
  })

  test('the same identity coming back needs no new link', () => {
    const call = createCall()
    call.join('aluno')
    call.leave('aluno', DisconnectReason.CLIENT_INITIATED)
    call.join('aluno')
    expect(call.followed).toEqual(['aluno'])
  })

  test('when the newest student leaves, the one still in the call is heard', () => {
    const call = createCall()
    call.join('aluno')
    call.join('outro')
    call.leave('outro', DisconnectReason.CLIENT_INITIATED)
    expect(call.followed).toEqual(['aluno', 'outro', 'aluno'])
    expect(call.seen).toEqual([])
  })

  test('another agent is never followed', () => {
    const call = createCall()
    call.join('aluno')
    call.join('agente', ParticipantKind.AGENT)
    call.leave('aluno', DisconnectReason.CLIENT_INITIATED)
    expect(call.followed).toEqual(['aluno'])
    expect(call.seen).toEqual(['left'])
  })

  test('a reload that happened while the agent was joining is followed', () => {
    const call = createCall(['antes', 'depois'])
    expect(call.followed).toEqual(['depois'])
    call.leave('antes', DisconnectReason.CLIENT_INITIATED)
    expect(call.seen).toEqual([])
  })
})
