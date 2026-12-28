import type {
  AnswerEnding,
  DiscardedTurnCreate,
  InteractionLogCreate,
  RetrievedChunkRef,
  TurnDiscardReason,
} from '@monibot/types'
import type { Question } from './question-assembler'

interface TurnTrackerOptions {
  sessionId: string
  ragEnabled: boolean
  onValid: (log: InteractionLogCreate) => void
  onDiscarded: (turn: DiscardedTurnCreate) => void
}

/** Measurements of one generated answer, identified by the SDK's speech id. */
interface AnswerLatency {
  llmTtftMs?: number
  llmTotalMs?: number
  ttsTtfbMs?: number
}

interface TurnState {
  id: string
  transcript: string
  /** Unknown when part of the question was lost: its turn then never counts as valid. */
  sttMs?: number
  /** In place of `sttMs` when the question was transcribed as it was spoken. */
  live?: Question['live']
  ragMs?: number
  chunks: RetrievedChunkRef[]
  /** Wall-clock ms when the student stopped speaking. */
  endedAt: number
  answer: AnswerLatency
  agentSpeakingAt?: number
  /** The student left while the answer was playing. */
  studentLeft?: boolean
  /** The student went on speaking before the answer started: the question is incomplete. */
  resumed?: boolean
}

const measured = (ms: number | null | undefined) => (typeof ms === 'number' ? Math.round(ms) : null)

const sttMeasurements = ({ sttMs, live }: TurnState) => ({
  sttLatencyMs: measured(sttMs),
  sttFirstPartialMs: measured(live?.firstPartialMs),
  sttFinalizationMs: measured(live?.finalizationMs),
})

/**
 * Assembles the per-turn latency telemetry from AgentSession events, which arrive in this order:
 * STT metrics → user turn completed (+ retrieval) → EOU → LLM → TTS → agent speaking → response.
 * Only the first LLM/TTS measurement of an answer counts, so later sentences never overwrite it.
 *
 * When the student talks over an answer, the next turn starts before the interrupted answer is
 * reported, so both turns stay open until then.
 */
export class TurnTracker {
  private pendingSttMs = 0
  private turn: TurnState | null = null
  /** The turn whose answer was playing when the current one started. */
  private interrupted: TurnState | null = null
  private studentPresent = true
  private readonly answers = new Map<string, AnswerLatency>()

  constructor(private readonly options: TurnTrackerOptions) {}

  /**
   * STT requests always precede the turn they belong to (even while an older turn is still open),
   * so they accumulate until the next turn starts.
   */
  onSttMetrics({ durationMs }: { durationMs: number }): void {
    this.pendingSttMs += durationMs
  }

  /**
   * Returns the id of the turn that starts, or continues when its question was resumed. It is
   * closed already (see `isOpen`) when the student left before their last words were transcribed.
   */
  onUserTurnCompleted({ transcript, endedAt, incomplete, live }: Question): string {
    const resumed = this.turn?.resumed ? this.turn : undefined
    if (!resumed) {
      this.discardInterrupted()
      if (this.turn?.agentSpeakingAt !== undefined) this.interrupted = this.turn
      else if (this.turn) this.discard(this.turn, 'superseded', null)
    }
    const id = resumed?.id ?? crypto.randomUUID()
    const heard = live ? { live } : { sttMs: (resumed?.sttMs ?? 0) + this.pendingSttMs }
    this.turn = {
      id,
      transcript,
      endedAt,
      ...(incomplete ? {} : heard),
      chunks: [],
      answer: {},
    }
    this.pendingSttMs = 0
    if (!this.studentPresent) this.onStudentLeft()
    return id
  }

  /**
   * Nothing of a question could be transcribed: it is recorded as a turn of its own. Returns whether
   * the student is there to be asked to repeat it.
   */
  onQuestionLost(): boolean {
    this.pendingSttMs = 0
    const lost = { id: crypto.randomUUID(), transcript: '', endedAt: 0, chunks: [], answer: {} }
    this.discard(lost, 'transcription_failed', null)
    return this.studentPresent
  }

  /**
   * The student went on with a question before its answer started. The turn waits for the complete
   * question, and everything measured for the partial one but its STT is dropped.
   */
  onQuestionResumed(): void {
    if (this.turn && this.turn.agentSpeakingAt === undefined) this.turn.resumed = true
  }

  /** The turn whose question the student is going on with. */
  get resumedTurnId(): string | undefined {
    return this.turn?.resumed ? this.turn.id : undefined
  }

  /** Whether the turn still waits for its answer; if not, the agent must not start one. */
  isOpen(turnId: string): boolean {
    return this.turn?.id === turnId && !this.turn.resumed
  }

  /** Nobody is left to listen: a playing answer ends here, and one not started has no turn. */
  onStudentLeft(): void {
    this.studentPresent = false
    // The words said before leaving may still be on their way: they complete the turn, or its end does.
    if (!this.turn || this.turn.resumed) return
    if (this.turn.agentSpeakingAt !== undefined) {
      this.turn.studentLeft = true
      return
    }
    this.discard(this.turn, 'student_left', null)
    this.turn = null
  }

  /** What was said before leaving is over: a question left unfinished is not continued. */
  onStudentReturned(): void {
    this.studentPresent = true
    this.pendingSttMs = 0
    if (!this.turn?.resumed) return
    this.discard(this.turn, 'student_left', null)
    this.turn = null
  }

  onRetrieval({
    ragLatencyMs,
    chunks,
  }: {
    ragLatencyMs: number
    chunks: RetrievedChunkRef[]
  }): void {
    if (!this.turn || !this.options.ragEnabled) return
    this.turn.ragMs = ragLatencyMs
    this.turn.chunks = chunks
  }

  /** The current turn gets no answer; an interrupted one may still be reported. */
  onRetrievalFailed(): void {
    if (this.turn) this.discard(this.turn, 'retrieval_failed', null)
    this.turn = null
  }

  /**
   * The LLM or the TTS gave up. Returns whether the current turn was waiting for that answer; one
   * already playing is reported by the SDK with the part that was heard.
   */
  onAnswerFailed(): boolean {
    if (!this.turn || this.turn.resumed || this.turn.agentSpeakingAt !== undefined) return false
    this.discard(this.turn, 'answer_failed', null)
    this.turn = null
    return true
  }

  /** `speechId` is the answer to this turn, possibly one already generated preemptively. */
  onEou({ speechId }: { speechId?: string }): void {
    if (!this.turn || this.turn.resumed || speechId === undefined) return
    this.turn.answer = this.answers.get(speechId) ?? {}
    this.answers.clear()
    this.answers.set(speechId, this.turn.answer)
  }

  /** Cancelled requests (e.g. preemptive generation) report a negative TTFT and are ignored. */
  onLlmMetrics({
    ttftMs,
    durationMs,
    cancelled,
    speechId,
  }: {
    ttftMs: number
    durationMs: number
    cancelled: boolean
    speechId?: string
  }): void {
    if (cancelled || ttftMs < 0) return
    const answer = this.answerOf(speechId)
    if (!answer || answer.llmTtftMs !== undefined) return
    answer.llmTtftMs = ttftMs
    answer.llmTotalMs = durationMs
  }

  onTtsMetrics({ ttfbMs, speechId }: { ttfbMs: number; speechId?: string }): void {
    const answer = this.answerOf(speechId)
    if (answer) answer.ttsTtfbMs ??= ttfbMs
  }

  /** Wall-clock ms when the first agent audio frame was played out to LiveKit. */
  onAgentSpeaking(atMs: number): void {
    // The next answer is playing: an interrupted one not reported by now never will be.
    this.discardInterrupted()
    if (this.turn && !this.turn.resumed) this.turn.agentSpeakingAt ??= atMs
  }

  /** Closes the turn it answers and returns its id, if any: the greeting answers none. */
  onAgentResponse(text: string, { interrupted }: { interrupted: boolean }): string | undefined {
    const answered = (interrupted && this.interrupted) || this.turn
    if (!answered || answered.resumed) return undefined
    const cutShort = answered.studentLeft ? 'student_left' : 'interrupted'
    this.close(answered, text, interrupted ? cutShort : 'complete')
    if (answered === this.interrupted) this.interrupted = null
    else this.turn = null
    return answered.id
  }

  onSessionEnd(): void {
    for (const turn of [this.interrupted, this.turn])
      if (turn) {
        const left = turn.resumed && !this.studentPresent
        this.discard(turn, left ? 'student_left' : 'session_ended', null)
      }
    this.interrupted = null
    this.turn = null
  }

  /** Without an id, a measurement belongs to the current turn. */
  private answerOf(speechId: string | undefined): AnswerLatency | undefined {
    if (speechId === undefined) return this.turn?.answer
    const answer = this.answers.get(speechId) ?? {}
    this.answers.set(speechId, answer)
    return answer
  }

  private discardInterrupted(): void {
    if (this.interrupted) this.discard(this.interrupted, 'superseded', null)
    this.interrupted = null
  }

  private close(turn: TurnState, agentResponse: string, answerEnding: AnswerEnding): void {
    const { agentSpeakingAt, endedAt, sttMs, live } = turn
    const { llmTtftMs, llmTotalMs, ttsTtfbMs } = turn.answer
    if (sttMs === undefined && !live) {
      this.discard(turn, 'transcription_failed', agentResponse)
      return
    }
    if (
      llmTtftMs === undefined ||
      llmTotalMs === undefined ||
      ttsTtfbMs === undefined ||
      agentSpeakingAt === undefined
    ) {
      this.discard(turn, 'incomplete_measurements', agentResponse)
      return
    }
    const e2e = agentSpeakingAt - endedAt
    if (e2e < 0) {
      this.discard(turn, 'negative_latency', agentResponse)
      return
    }

    this.options.onValid({
      turnId: turn.id,
      sessionId: this.options.sessionId,
      studentTranscript: turn.transcript,
      agentResponse,
      answerEnding,
      retrievedChunks: this.options.ragEnabled ? turn.chunks : [],
      ...sttMeasurements(turn),
      ragLatencyMs: this.options.ragEnabled ? Math.round(turn.ragMs ?? 0) : 0,
      llmTtftMs: Math.round(llmTtftMs),
      llmTotalLatencyMs: Math.round(llmTotalMs),
      ttsLatencyMs: Math.round(ttsTtfbMs),
      totalE2eLatencyMs: Math.round(e2e),
    })
  }

  private discard(turn: TurnState, reason: TurnDiscardReason, agentResponse: string | null): void {
    this.options.onDiscarded({
      turnId: turn.id,
      sessionId: this.options.sessionId,
      reason,
      studentTranscript: turn.transcript,
      agentResponse,
      ...sttMeasurements(turn),
      ragLatencyMs: this.options.ragEnabled ? measured(turn.ragMs) : 0,
      llmTtftMs: measured(turn.answer.llmTtftMs),
      llmTotalLatencyMs: measured(turn.answer.llmTotalMs),
      ttsLatencyMs: measured(turn.answer.ttsTtfbMs),
    })
  }
}
