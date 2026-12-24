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

function createCall() {
  const remoteParticipants = new Map<string, RemoteParticipant>()
  const room = Object.assign(new EventEmitter(), { remoteParticipants }) as unknown as Room
  const seen: string[] = []
  watchStudentPresence(room, {
    onLeft: () => seen.push('left'),
    onReturned: () => seen.push('returned'),
    graceMs: GRACE_MS,
  })
  const participant = (identity: string, kind: ParticipantKind, reason?: DisconnectReason) =>
    ({ identity, kind, disconnectReason: reason }) as RemoteParticipant
  return {
    seen,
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
})
