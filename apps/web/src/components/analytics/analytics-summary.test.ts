import { describe, expect, test } from 'bun:test'
import type { SessionParticipant } from '@monibot/types'
import {
  countCallAccounts,
  describeCallAccounts,
  latencyStdDev,
  scalePercent,
} from './analytics-summary'

const joined = (userId: string | null, session: number): SessionParticipant => ({
  sessionId: `00000000-0000-4000-8000-00000000000${session}`,
  userId,
  name: userId,
  joinedAt: '2026-12-26T12:00:00.000Z',
})

describe('countCallAccounts', () => {
  test('counts an account that joined several sessions once', () => {
    const rows = [joined('a', 1), joined('a', 2), joined('b', 1)]
    expect(countCallAccounts(rows)).toEqual({ accounts: 2, deletedEntries: 0 })
  })

  test('keeps entries of deleted accounts apart: how many people they were is unknown', () => {
    const rows = [joined(null, 1), joined(null, 2), joined('a', 2)]
    expect(countCallAccounts(rows)).toEqual({ accounts: 1, deletedEntries: 2 })
  })
})

describe('describeCallAccounts', () => {
  test('says nothing while the participants are not loaded, instead of 0', () => {
    expect(describeCallAccounts(undefined)).toBeNull()
  })

  test('mentions deleted accounts only when there are some, in the right number', () => {
    expect(describeCallAccounts([joined('a', 1)])).toBe('1\u00a0conta nas chamadas')
    expect(describeCallAccounts([joined('a', 1), joined('b', 1), joined(null, 1)])).toBe(
      '2\u00a0contas nas chamadas + 1\u00a0entrada de conta apagada'
    )
    expect(describeCallAccounts([joined(null, 1), joined(null, 2)])).toBe(
      '0\u00a0contas nas chamadas + 2\u00a0entradas de contas apagadas'
    )
  })
})

describe('scalePercent', () => {
  test('starts a 1–5 scale at 1, so the lowest score has no bar', () => {
    expect(scalePercent(1, [1, 5])).toBe(0)
    expect(scalePercent(3, [1, 5])).toBe(50)
    expect(scalePercent(5, [1, 5])).toBe(100)
  })

  test('never draws outside the scale', () => {
    expect(scalePercent(0, [1, 5])).toBe(0)
    expect(scalePercent(101, [0, 100])).toBe(100)
  })
})

describe('latencyStdDev', () => {
  const summary = { mean: 100, p50: 100, p95: 100, stdDev: 0 }

  test('is unknown with a single turn, although the API sends 0', () => {
    expect(latencyStdDev(summary, 1)).toBeNull()
  })

  test('keeps a real 0, as in RAG without retrieval', () => {
    expect(latencyStdDev(summary, 2)).toBe(0)
  })
})
