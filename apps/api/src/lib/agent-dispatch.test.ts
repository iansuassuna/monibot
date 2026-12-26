import { describe, expect, test } from 'bun:test'
import {
  AGENT_PARTICIPANT_KIND,
  DISPATCH_JOIN_GRACE_MS,
  dispatchSessionId,
  isAgentInRoom,
  isOrphanedDispatch,
  isSameDispatch,
  MAX_DISPATCH_ATTEMPTS,
  nextArrivalCheck,
} from './agent-dispatch'

const SESSION_ID = 'c87563d8-0f38-461c-bc66-25335a0dc781'

describe('dispatchSessionId', () => {
  test('reads the session id the API attached to the dispatch', () => {
    const metadata = { sessionId: SESSION_ID, callAccountUserId: '@monibot-chamada:localhost' }
    expect(dispatchSessionId(JSON.stringify(metadata))).toBe(SESSION_ID)
  })

  test('returns undefined for dispatches without metadata (created by other tools)', () => {
    expect(dispatchSessionId('')).toBeUndefined()
  })

  test('returns undefined for malformed JSON instead of throwing', () => {
    expect(dispatchSessionId('{"sessionId":')).toBeUndefined()
  })

  test('returns undefined when the metadata does not carry a valid session id', () => {
    expect(dispatchSessionId(JSON.stringify({ sessionId: 'not-a-uuid' }))).toBeUndefined()
    expect(dispatchSessionId(JSON.stringify({ other: SESSION_ID }))).toBeUndefined()
  })
})

describe('isSameDispatch', () => {
  const wanted = { sessionId: SESSION_ID, callAccountUserId: '@monibot-chamada:localhost' }

  test('recognizes the dispatch of the same agent, so it is never doubled', () => {
    expect(isSameDispatch(JSON.stringify(wanted), wanted)).toBe(true)
  })

  test('an agent of another session or account, or without metadata, is not the same', () => {
    const otherSession = { ...wanted, sessionId: '0ebf6030-9571-492d-95de-74482e78087c' }
    const otherAccount = { ...wanted, callAccountUserId: '@outro-chamada:localhost' }
    expect(isSameDispatch(JSON.stringify(otherSession), wanted)).toBe(false)
    expect(isSameDispatch(JSON.stringify(otherAccount), wanted)).toBe(false)
    expect(isSameDispatch('', wanted)).toBe(false)
  })

  test('a dispatch left from the shared-password calls is replaced', () => {
    const shared = { sessionId: SESSION_ID, participantIdentity: 'Rry1ojzjgj' }
    expect(isSameDispatch(JSON.stringify(shared), wanted)).toBe(false)
  })
})

describe('isAgentInRoom', () => {
  test('a student alone in the room is not the agent', () => {
    expect(isAgentInRoom([{ kind: 0 }])).toBe(false)
    expect(isAgentInRoom([])).toBe(false)
    expect(isAgentInRoom([{ kind: 0 }, { kind: AGENT_PARTICIPANT_KIND }])).toBe(true)
  })
})

describe('isOrphanedDispatch', () => {
  const nowMs = 1_794_264_339_632
  const createdNsAgo = (ms: number) => BigInt(nowMs - ms) * 1_000_000n

  test('a dispatch whose agent is in the room is alive', () => {
    expect(
      isOrphanedDispatch({ createdAtNs: createdNsAgo(60_000), agentInRoom: true, nowMs })
    ).toBe(false)
  })

  test('a fresh dispatch is alive while its agent is still connecting', () => {
    expect(
      isOrphanedDispatch({ createdAtNs: createdNsAgo(2_000), agentInRoom: false, nowMs })
    ).toBe(false)
  })

  test('a dispatch left behind by a restarted worker is orphaned (LiveKit still says RUNNING)', () => {
    expect(
      isOrphanedDispatch({ createdAtNs: createdNsAgo(9 * 60_000), agentInRoom: false, nowMs })
    ).toBe(true)
  })

  test('the grace period boundary still counts as connecting', () => {
    expect(
      isOrphanedDispatch({
        createdAtNs: createdNsAgo(DISPATCH_JOIN_GRACE_MS),
        agentInRoom: false,
        nowMs,
      })
    ).toBe(false)
  })

  test('an agent who came and left at once is not waited for as if still connecting', () => {
    const dispatch = { createdAtNs: createdNsAgo(8_000), agentInRoom: false, nowMs }
    expect(isOrphanedDispatch({ ...dispatch, agentJoinedAtMs: nowMs - 3_000 })).toBe(true)
  })

  test('the arrival of the agent before it does not end a new dispatch', () => {
    const dispatch = { createdAtNs: createdNsAgo(2_000), agentInRoom: false, nowMs }
    expect(isOrphanedDispatch({ ...dispatch, agentJoinedAtMs: nowMs - 3_000 })).toBe(false)
  })

  test('a dispatch without a creation time and no agent is orphaned', () => {
    expect(isOrphanedDispatch({ createdAtNs: undefined, agentInRoom: false, nowMs })).toBe(true)
  })
})

describe('nextArrivalCheck', () => {
  test('nothing more to do once the agent is in the room', () => {
    expect(nextArrivalCheck({ agentInRoom: true, studentWaiting: true, attempt: 1 })).toBe(
      'arrived'
    )
  })

  test('re-dispatches while a student waits and no agent came (LiveKit dropped the job)', () => {
    expect(nextArrivalCheck({ agentInRoom: false, studentWaiting: true, attempt: 1 })).toBe('retry')
  })

  test('stops when the student has left: nobody needs the agent any more', () => {
    expect(nextArrivalCheck({ agentInRoom: false, studentWaiting: false, attempt: 1 })).toBe(
      'give_up'
    )
  })

  test('gives up after the last attempt instead of retrying forever', () => {
    expect(
      nextArrivalCheck({ agentInRoom: false, studentWaiting: true, attempt: MAX_DISPATCH_ATTEMPTS })
    ).toBe('give_up')
  })
})
