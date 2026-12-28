import { describe, expect, test } from 'bun:test'
import type { DiscardedTurnCreate, InteractionLogCreate } from '@monibot/types'
import { TurnTracker } from './turn-tracker'

const SESSION_ID = '0b9f1c2e-3d4a-4b5c-8d6e-7f8091a2b3c4'
const CHUNK = {
  chunkId: '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f',
  score: 0.81,
  excerpt: 'O laço while repete…',
}

function createTracker({ ragEnabled }: { ragEnabled: boolean }) {
  const valid: InteractionLogCreate[] = []
  const discarded: DiscardedTurnCreate[] = []
  const tracker = new TurnTracker({
    sessionId: SESSION_ID,
    ragEnabled,
    onValid: (log) => valid.push(log),
    onDiscarded: (turn) => discarded.push(turn),
  })
  return { tracker, valid, discarded }
}

const COMPLETE = { interrupted: false }

function completeTurn(
  tracker: TurnTracker,
  overrides: { agentSpeakingAt?: number; endedAt?: number } = {}
) {
  tracker.onSttMetrics({ durationMs: 311.6 })
  tracker.onUserTurnCompleted({
    transcript: 'Por que meu while não para?',
    endedAt: overrides.endedAt ?? 10_000,
  })
  tracker.onRetrieval({ ragLatencyMs: 48, chunks: [CHUNK] })
  tracker.onLlmMetrics({ ttftMs: 420.4, durationMs: 1800.2, cancelled: false })
  tracker.onTtsMetrics({ ttfbMs: 150.5 })
  tracker.onAgentSpeaking(overrides.agentSpeakingAt ?? 10_980)
  tracker.onAgentResponse('O que acontece com a variável de controle a cada volta?', COMPLETE)
}

/** One answered turn as the SDK reports it up to the moment its answer starts playing. */
function speakAnswer(tracker: TurnTracker, name: string, at: number) {
  tracker.onSttMetrics({ durationMs: 1000 })
  const turnId = tracker.onUserTurnCompleted({ transcript: `pergunta ${name}`, endedAt: at })
  tracker.onEou({ speechId: name })
  tracker.onLlmMetrics({ ttftMs: 700, durationMs: 2000, cancelled: false, speechId: name })
  tracker.onTtsMetrics({ ttfbMs: 300, speechId: name })
  tracker.onAgentSpeaking(at + 2500)
  return turnId
}

describe('TurnTracker', () => {
  test('assembles a complete turn into an interaction log with integer milliseconds', () => {
    const { tracker, valid, discarded } = createTracker({ ragEnabled: true })
    completeTurn(tracker)
    expect(discarded).toEqual([])
    expect(valid).toEqual([
      {
        turnId: expect.any(String),
        sessionId: SESSION_ID,
        studentTranscript: 'Por que meu while não para?',
        agentResponse: 'O que acontece com a variável de controle a cada volta?',
        retrievedChunks: [CHUNK],
        sttLatencyMs: 312,
        sttFirstPartialMs: null,
        sttFinalizationMs: null,
        ragLatencyMs: 48,
        llmTtftMs: 420,
        llmTotalLatencyMs: 1800,
        ttsLatencyMs: 151,
        totalE2eLatencyMs: 980,
        answerEnding: 'complete',
      },
    ])
  })

  test('live transcription has its own measurements and never a request time', () => {
    const { tracker, valid, discarded } = createTracker({ ragEnabled: false })
    const answer = () => {
      tracker.onLlmMetrics({ ttftMs: 420, durationMs: 1800, cancelled: false })
      tracker.onTtsMetrics({ ttfbMs: 150 })
      tracker.onAgentSpeaking(12_000)
      tracker.onAgentResponse('O que muda a cada volta?', COMPLETE)
    }
    const question = { transcript: 'E o while?', endedAt: 10_000 }
    tracker.onUserTurnCompleted({
      ...question,
      live: { firstPartialMs: 640.4, finalizationMs: 700 },
    })
    answer()
    // The words came only at the end: that is an absent partial, not a missing measurement.
    tracker.onUserTurnCompleted({
      ...question,
      live: { firstPartialMs: null, finalizationMs: 810 },
    })
    answer()
    expect(
      valid.map((log) => [log.sttLatencyMs, log.sttFirstPartialMs, log.sttFinalizationMs])
    ).toEqual([
      [null, 640, 700],
      [null, null, 810],
    ])

    tracker.onUserTurnCompleted({
      ...question,
      incomplete: true,
      live: { firstPartialMs: 600, finalizationMs: 900 },
    })
    answer()
    expect(valid).toHaveLength(2)
    expect(discarded).toMatchObject([
      { reason: 'transcription_failed', sttLatencyMs: null, sttFinalizationMs: null },
    ])
  })

  test('two identical turns get different ids, or the second would be taken for a resend', () => {
    const { tracker, valid } = createTracker({ ragEnabled: true })
    completeTurn(tracker)
    completeTurn(tracker)
    expect(new Set(valid.map((log) => log.turnId)).size).toBe(2)
  })

  test('an answer talked over is recorded under the id of the question it answers', () => {
    const { tracker, valid } = createTracker({ ragEnabled: false })
    const started = speakAnswer(tracker, 'A', 10_000)
    const next = tracker.onUserTurnCompleted({ transcript: 'pergunta B', endedAt: 1_000 })
    expect(tracker.onAgentResponse('resposta A', { interrupted: true })).toBe(started)
    expect(valid.map((log) => log.turnId)).toEqual([started])
    expect(next).not.toBe(started)
  })

  test('the greeting belongs to no turn', () => {
    const { tracker } = createTracker({ ragEnabled: true })
    expect(tracker.onAgentResponse('Olá!', COMPLETE)).toBeUndefined()
  })

  test('tells an answer talked over from one the student left', () => {
    const { tracker, valid } = createTracker({ ragEnabled: false })
    speakAnswer(tracker, 'A', 10_000)
    tracker.onAgentResponse('começo da resposta A', { interrupted: true })
    speakAnswer(tracker, 'B', 20_000)
    tracker.onStudentLeft()
    tracker.onAgentResponse('começo da resposta B', { interrupted: true })
    expect(valid.map((log) => [log.agentResponse, log.answerEnding])).toEqual([
      ['começo da resposta A', 'interrupted'],
      ['começo da resposta B', 'student_left'],
    ])
  })

  test('an answer that finished as the student left was heard in full', () => {
    const { tracker, valid } = createTracker({ ragEnabled: false })
    speakAnswer(tracker, 'A', 10_000)
    tracker.onStudentLeft()
    tracker.onAgentResponse('resposta A', COMPLETE)
    expect(valid.map((log) => log.answerEnding)).toEqual(['complete'])
  })

  test('discards a turn whose student left before any audio, and the answer must not start', () => {
    const { tracker, valid, discarded } = createTracker({ ragEnabled: true })
    const turnId = tracker.onUserTurnCompleted({ transcript: 'pergunta', endedAt: 1_000 })
    expect(tracker.isOpen(turnId)).toBe(true)
    tracker.onStudentLeft()
    tracker.onStudentReturned()
    expect(tracker.isOpen(turnId)).toBe(false)
    tracker.onSessionEnd()
    expect(valid).toEqual([])
    expect(discarded.map((turn) => [turn.turnId, turn.reason])).toEqual([[turnId, 'student_left']])
  })

  test('a question transcribed after its student left gets no answer until they return', () => {
    const { tracker, discarded } = createTracker({ ragEnabled: true })
    tracker.onStudentLeft()
    const late = tracker.onUserTurnCompleted({ transcript: 'pergunta tardia', endedAt: 1_000 })
    expect(tracker.isOpen(late)).toBe(false)
    expect(discarded.map((turn) => turn.reason)).toEqual(['student_left'])
    tracker.onStudentReturned()
    expect(
      tracker.isOpen(tracker.onUserTurnCompleted({ transcript: 'de volta', endedAt: 1_000 }))
    ).toBe(true)
  })

  test('forces ragLatencyMs = 0 and no chunks when RAG is disabled, even if retrieval is reported', () => {
    const { tracker, valid } = createTracker({ ragEnabled: false })
    completeTurn(tracker)
    expect(valid[0]).toMatchObject({ ragLatencyMs: 0, retrievedChunks: [] })
  })

  test('sums STT requests from several utterances in the same user turn', () => {
    const { tracker, valid } = createTracker({ ragEnabled: true })
    tracker.onSttMetrics({ durationMs: 200 })
    completeTurn(tracker)
    expect(valid[0]?.sttLatencyMs).toBe(512)
  })

  test('keeps the first LLM and TTS measurement of the turn (later sentences do not overwrite it)', () => {
    const { tracker, valid } = createTracker({ ragEnabled: true })
    tracker.onUserTurnCompleted({ transcript: 'pergunta', endedAt: 1_000 })
    tracker.onLlmMetrics({ ttftMs: 400, durationMs: 1500, cancelled: false })
    tracker.onLlmMetrics({ ttftMs: 999, durationMs: 9999, cancelled: false })
    tracker.onTtsMetrics({ ttfbMs: 120 })
    tracker.onTtsMetrics({ ttfbMs: 80 })
    tracker.onAgentSpeaking(1_900)
    tracker.onAgentSpeaking(5_000)
    tracker.onAgentResponse('resposta', COMPLETE)
    expect(valid[0]).toMatchObject({
      llmTtftMs: 400,
      llmTotalLatencyMs: 1500,
      ttsLatencyMs: 120,
      totalE2eLatencyMs: 900,
    })
  })

  test('ignores cancelled or unmeasured LLM requests (e.g. preemptive generation) and keeps the real one', () => {
    const { tracker, valid } = createTracker({ ragEnabled: true })
    tracker.onUserTurnCompleted({ transcript: 'pergunta', endedAt: 1_000 })
    tracker.onLlmMetrics({ ttftMs: -1, durationMs: 50, cancelled: true })
    tracker.onLlmMetrics({ ttftMs: -1, durationMs: 0, cancelled: false })
    tracker.onLlmMetrics({ ttftMs: 410, durationMs: 1600, cancelled: false })
    tracker.onTtsMetrics({ ttfbMs: 110 })
    tracker.onAgentSpeaking(1_800)
    tracker.onAgentResponse('resposta', COMPLETE)
    expect(valid[0]).toMatchObject({ llmTtftMs: 410, llmTotalLatencyMs: 1600 })
  })

  test('keeps a preemptive answer measured before its turn was complete (no RAG)', () => {
    const { tracker, valid } = createTracker({ ragEnabled: false })
    tracker.onLlmMetrics({ ttftMs: 300, durationMs: 500, cancelled: false, speechId: 'adiantada' })
    tracker.onUserTurnCompleted({ transcript: 'pergunta', endedAt: 1_000 })
    tracker.onEou({ speechId: 'adiantada' })
    tracker.onTtsMetrics({ ttfbMs: 110, speechId: 'adiantada' })
    tracker.onAgentSpeaking(1_800)
    tracker.onAgentResponse('resposta', COMPLETE)
    expect(valid[0]).toMatchObject({ llmTtftMs: 300, llmTotalLatencyMs: 500 })
  })

  test('talking over an answer loses neither turn, though it is reported after the next one starts', () => {
    const { tracker, valid, discarded } = createTracker({ ragEnabled: false })
    speakAnswer(tracker, 'A', 10_000)
    tracker.onSttMetrics({ durationMs: 900 })
    tracker.onUserTurnCompleted({ transcript: 'pergunta B', endedAt: 20_000 })
    tracker.onAgentResponse('começo da resposta A', { interrupted: true })
    tracker.onEou({ speechId: 'B' })
    // A late sentence of the interrupted answer must not count for the new one.
    tracker.onTtsMetrics({ ttfbMs: 9_999, speechId: 'A' })
    tracker.onLlmMetrics({ ttftMs: 600, durationMs: 1200, cancelled: false, speechId: 'B' })
    tracker.onTtsMetrics({ ttfbMs: 200, speechId: 'B' })
    tracker.onAgentSpeaking(22_000)
    tracker.onAgentResponse('resposta B', COMPLETE)

    expect(discarded).toEqual([])
    expect(valid).toEqual([
      expect.objectContaining({
        studentTranscript: 'pergunta A',
        agentResponse: 'começo da resposta A',
        sttLatencyMs: 1000,
        totalE2eLatencyMs: 2500,
      }),
      expect.objectContaining({
        studentTranscript: 'pergunta B',
        agentResponse: 'resposta B',
        sttLatencyMs: 900,
        llmTtftMs: 600,
        ttsLatencyMs: 200,
        totalE2eLatencyMs: 2000,
      }),
    ])
  })

  test('an interrupted answer that is never reported does not take the next one', () => {
    const { tracker, valid, discarded } = createTracker({ ragEnabled: false })
    speakAnswer(tracker, 'A', 10_000)
    speakAnswer(tracker, 'B', 20_000)
    tracker.onAgentResponse('começo da resposta B', { interrupted: true })
    expect(discarded).toEqual([
      expect.objectContaining({ studentTranscript: 'pergunta A', reason: 'superseded' }),
    ])
    expect(valid.map((log) => log.studentTranscript)).toEqual(['pergunta B'])
  })

  test('discards an answer interrupted before any audio, keeping what was measured', () => {
    const { tracker, discarded } = createTracker({ ragEnabled: true })
    tracker.onSttMetrics({ durationMs: 300 })
    const turnId = tracker.onUserTurnCompleted({ transcript: 'pergunta', endedAt: 1_000 })
    tracker.onLlmMetrics({ ttftMs: 400, durationMs: 1500, cancelled: false })
    tracker.onAgentResponse('resposta parcial', { interrupted: true })
    // What was not measured is null, never 0.
    expect(discarded).toEqual([
      {
        turnId,
        sessionId: SESSION_ID,
        reason: 'incomplete_measurements',
        studentTranscript: 'pergunta',
        agentResponse: 'resposta parcial',
        sttLatencyMs: 300,
        sttFirstPartialMs: null,
        sttFinalizationMs: null,
        ragLatencyMs: null,
        llmTtftMs: 400,
        llmTotalLatencyMs: 1500,
        ttsLatencyMs: null,
      },
    ])
  })

  test('discards an answer that started before the question ended, instead of a negative total', () => {
    const { tracker, valid, discarded } = createTracker({ ragEnabled: true })
    completeTurn(tracker, { endedAt: 10_000, agentSpeakingAt: 9_000 })
    expect(valid).toEqual([])
    expect(discarded.map((turn) => turn.reason)).toEqual(['negative_latency'])
  })

  test('a new user turn discards one not yet answered and starts clean', () => {
    const { tracker, valid, discarded } = createTracker({ ragEnabled: true })
    tracker.onSttMetrics({ durationMs: 300 })
    tracker.onUserTurnCompleted({ transcript: 'primeira', endedAt: 1_000 })
    tracker.onSttMetrics({ durationMs: 250 })
    tracker.onUserTurnCompleted({ transcript: 'segunda', endedAt: 2_000 })
    expect(discarded).toEqual([
      expect.objectContaining({ reason: 'superseded', studentTranscript: 'primeira' }),
    ])
    tracker.onLlmMetrics({ ttftMs: 300, durationMs: 900, cancelled: false })
    tracker.onTtsMetrics({ ttfbMs: 100 })
    tracker.onAgentSpeaking(2_700)
    tracker.onAgentResponse('resposta', COMPLETE)
    // The discarded turn's STT time must not leak into the new turn.
    expect(valid[0]).toMatchObject({ studentTranscript: 'segunda', sttLatencyMs: 250 })
  })

  test('a failed retrieval discards only its own turn, not the answer it interrupted', () => {
    const { tracker, valid, discarded } = createTracker({ ragEnabled: true })
    speakAnswer(tracker, 'A', 10_000)
    tracker.onUserTurnCompleted({ transcript: 'pergunta B', endedAt: 1_000 })
    tracker.onRetrievalFailed()
    tracker.onAgentResponse('começo da resposta A', { interrupted: true })
    expect(discarded.map((turn) => turn.reason)).toEqual(['retrieval_failed'])
    expect(valid.map((log) => log.studentTranscript)).toEqual(['pergunta A'])
  })

  test('a question whose answer failed is recorded as such, and the next one is a new turn', () => {
    const { tracker, discarded } = createTracker({ ragEnabled: false })
    tracker.onSttMetrics({ durationMs: 300 })
    const failed = tracker.onUserTurnCompleted({ transcript: 'pergunta A', endedAt: 1_000 })
    expect(tracker.onAnswerFailed()).toBe(true)
    tracker.onQuestionResumed()
    tracker.onSttMetrics({ durationMs: 200 })
    expect(tracker.onUserTurnCompleted({ transcript: 'pergunta B', endedAt: 9_000 })).not.toBe(
      failed
    )
    tracker.onSessionEnd()
    expect(discarded).toEqual([
      expect.objectContaining({ turnId: failed, reason: 'answer_failed', sttLatencyMs: 300 }),
      expect.objectContaining({ studentTranscript: 'pergunta B', sttLatencyMs: 200 }),
    ])
  })

  test('a failure closes neither an answer being heard nor a question being completed', () => {
    const { tracker, valid, discarded } = createTracker({ ragEnabled: false })
    expect(tracker.onAnswerFailed()).toBe(false)
    speakAnswer(tracker, 'A', 10_000)
    expect(tracker.onAnswerFailed()).toBe(false)
    tracker.onAgentResponse('começo da resposta A', { interrupted: true })
    tracker.onUserTurnCompleted({ transcript: 'Tenho uma dúvida', endedAt: 20_000 })
    tracker.onQuestionResumed()
    expect(tracker.onAnswerFailed()).toBe(false)
    expect(valid.map((log) => log.studentTranscript)).toEqual(['pergunta A'])
    expect(discarded).toEqual([])
  })

  test('a call that ends mid-answer records each open turn once', () => {
    const { tracker, valid, discarded } = createTracker({ ragEnabled: false })
    speakAnswer(tracker, 'A', 10_000)
    tracker.onUserTurnCompleted({ transcript: 'pergunta B', endedAt: 1_000 })
    tracker.onSessionEnd()
    tracker.onSessionEnd()
    tracker.onAgentResponse('tarde demais', COMPLETE)
    expect(valid).toEqual([])
    expect(discarded.map((turn) => [turn.studentTranscript, turn.reason])).toEqual([
      ['pergunta A', 'session_ended'],
      ['pergunta B', 'session_ended'],
    ])
  })

  test('agent responses outside a user turn (e.g. the greeting) produce no record', () => {
    const { tracker, valid, discarded } = createTracker({ ragEnabled: true })
    tracker.onTtsMetrics({ ttfbMs: 100, speechId: 'saudação' })
    tracker.onAgentSpeaking(500)
    tracker.onAgentResponse('Olá! Sou o MoniBot.', COMPLETE)
    expect([...valid, ...discarded]).toEqual([])
  })

  test('a question taken back before its answer stays one turn, timed from its last words', () => {
    const { tracker, valid, discarded } = createTracker({ ragEnabled: true })
    tracker.onSttMetrics({ durationMs: 300 })
    const started = tracker.onUserTurnCompleted({ transcript: 'Tenho uma dúvida', endedAt: 1_000 })
    tracker.onRetrieval({ ragLatencyMs: 90, chunks: [CHUNK] })
    tracker.onEou({ speechId: 'parcial' })
    tracker.onLlmMetrics({ ttftMs: 100, durationMs: 200, cancelled: false, speechId: 'parcial' })
    tracker.onQuestionResumed()
    expect(tracker.isOpen(started)).toBe(false)
    // The cancelled answer may still be reported; the turn is waiting for its real one.
    expect(tracker.onAgentResponse('', { interrupted: true })).toBeUndefined()

    tracker.onSttMetrics({ durationMs: 200 })
    const resumed = tracker.onUserTurnCompleted({
      transcript: 'Tenho uma dúvida sobre o while',
      endedAt: 4_000,
    })
    expect(resumed).toBe(started)
    expect(tracker.isOpen(resumed)).toBe(true)
    tracker.onRetrieval({ ragLatencyMs: 40, chunks: [] })
    tracker.onEou({ speechId: 'completa' })
    tracker.onLlmMetrics({ ttftMs: 400, durationMs: 900, cancelled: false, speechId: 'completa' })
    tracker.onTtsMetrics({ ttfbMs: 100, speechId: 'completa' })
    tracker.onAgentSpeaking(5_500)
    tracker.onAgentResponse('resposta', COMPLETE)
    expect(discarded).toEqual([])
    expect(valid).toEqual([
      expect.objectContaining({
        turnId: started,
        studentTranscript: 'Tenho uma dúvida sobre o while',
        retrievedChunks: [],
        sttLatencyMs: 500,
        sttFirstPartialMs: null,
        sttFinalizationMs: null,
        ragLatencyMs: 40,
        llmTtftMs: 400,
        totalE2eLatencyMs: 1500,
      }),
    ])
  })

  test('a question cut by the student leaving is recorded once, as left', () => {
    const { tracker, discarded } = createTracker({ ragEnabled: false })
    tracker.onUserTurnCompleted({ transcript: 'Tenho uma dúvida', endedAt: 1_000 })
    tracker.onQuestionResumed()
    tracker.onStudentLeft()
    tracker.onUserTurnCompleted({ transcript: 'Tenho uma dúvida sobre', endedAt: 2_000 })
    tracker.onSessionEnd()
    expect(discarded.map((turn) => [turn.studentTranscript, turn.reason])).toEqual([
      ['Tenho uma dúvida sobre', 'student_left'],
    ])
  })

  test('a question whose rest never arrived because the student left is not lost', () => {
    const { tracker, discarded } = createTracker({ ragEnabled: false })
    tracker.onUserTurnCompleted({ transcript: 'Tenho uma dúvida', endedAt: 1_000 })
    tracker.onQuestionResumed()
    tracker.onStudentLeft()
    tracker.onSessionEnd()
    expect(discarded.map((turn) => turn.reason)).toEqual(['student_left'])
  })

  test('a question left unfinished is not continued by the one asked on return', () => {
    const { tracker, discarded } = createTracker({ ragEnabled: false })
    const left = tracker.onUserTurnCompleted({ transcript: 'Tenho uma dúvida', endedAt: 1_000 })
    tracker.onQuestionResumed()
    tracker.onStudentLeft()
    tracker.onSttMetrics({ durationMs: 700 })
    tracker.onStudentReturned()
    tracker.onSttMetrics({ durationMs: 200 })
    const next = tracker.onUserTurnCompleted({ transcript: 'O que é uma lista?', endedAt: 90_000 })
    expect(next).not.toBe(left)
    tracker.onSessionEnd()
    expect(discarded).toEqual([
      expect.objectContaining({ turnId: left, reason: 'student_left' }),
      expect.objectContaining({ turnId: next, sttLatencyMs: 200 }),
    ])
  })

  test('a lost question is recorded without words or invented measurements', () => {
    const { tracker, valid, discarded } = createTracker({ ragEnabled: true })
    tracker.onSttMetrics({ durationMs: 900 })
    expect(tracker.onQuestionLost()).toBe(true)
    expect(valid).toEqual([])
    expect(discarded).toEqual([
      {
        turnId: expect.any(String),
        sessionId: SESSION_ID,
        reason: 'transcription_failed',
        studentTranscript: '',
        agentResponse: null,
        sttLatencyMs: null,
        sttFirstPartialMs: null,
        sttFinalizationMs: null,
        ragLatencyMs: null,
        llmTtftMs: null,
        llmTotalLatencyMs: null,
        ttsLatencyMs: null,
      },
    ])
    completeTurn(tracker)
    expect(valid.map((log) => log.sttLatencyMs)).toEqual([312])
  })

  test('a question lost over an answer leaves that answer’s turn as it was', () => {
    const { tracker, valid, discarded } = createTracker({ ragEnabled: false })
    const turnId = speakAnswer(tracker, 'A', 10_000)
    tracker.onQuestionLost()
    tracker.onAgentResponse('começo da resposta', { interrupted: true })
    expect(valid.map((log) => [log.turnId, log.answerEnding])).toEqual([[turnId, 'interrupted']])
    expect(discarded.map((turn) => turn.reason)).toEqual(['transcription_failed'])
  })

  test('nobody is asked to repeat after leaving, but the loss counts', () => {
    const { tracker, discarded } = createTracker({ ragEnabled: false })
    tracker.onStudentLeft()
    expect(tracker.onQuestionLost()).toBe(false)
    expect(discarded.map((turn) => turn.reason)).toEqual(['transcription_failed'])
  })

  test('an answer to a question that lost a piece is no valid measurement', () => {
    const { tracker, valid, discarded } = createTracker({ ragEnabled: false })
    tracker.onSttMetrics({ durationMs: 900 })
    tracker.onUserTurnCompleted({
      transcript: 'Por que o while',
      endedAt: 10_000,
      incomplete: true,
    })
    tracker.onLlmMetrics({ ttftMs: 400, durationMs: 1800, cancelled: false })
    tracker.onTtsMetrics({ ttfbMs: 150 })
    tracker.onAgentSpeaking(42_000)
    tracker.onAgentResponse('O que muda a cada volta?', COMPLETE)
    expect(valid).toEqual([])
    expect(discarded).toEqual([
      expect.objectContaining({
        reason: 'transcription_failed',
        studentTranscript: 'Por que o while',
        agentResponse: 'O que muda a cada volta?',
        sttLatencyMs: null,
      }),
    ])
  })
})
