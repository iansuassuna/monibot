/** One stretch of speech between two pauses, transcribed. */
interface Utterance {
  text: string
  /** Wall-clock ms when the student stopped speaking. */
  endedAt: number
}

export interface Question {
  transcript: string
  /** Wall-clock ms when the student stopped speaking for the last time. */
  endedAt: number
}

/**
 * Where the student's speech is: `transcribing` once they are silent and words are still missing,
 * then `asked` with a complete question, or `silent` when it was only noise.
 */
export type SpeechPhase = 'speaking' | 'transcribing' | 'asked' | 'silent'

interface QuestionAssemblerOptions {
  onComplete: (question: Question) => void
  /** The student went on speaking after `take`, before the answer started. */
  onResumed: () => void
  onPhase: (phase: SpeechPhase) => void
}

/**
 * Joins what the student says between pauses into one question. The VAD cuts speech at every
 * pause of about half a second, and utterances are transcribed one at a time, so the SDK alone
 * would answer each piece as a question of its own.
 *
 * A question is complete when the student is silent and nothing is left to transcribe. Until its
 * answer starts (`release`), speaking again takes it back, to be completed with the new words.
 */
export class QuestionAssembler {
  private utterances: Utterance[] = []
  private speaking = false
  private transcribing = 0
  private taken = false
  /** Transcriptions queued from before `reset`: their words are dropped. */
  private stale = 0
  private speechIsStale = false

  constructor(private readonly options: QuestionAssemblerOptions) {}

  onSpeechStart(): void {
    this.speaking = true
    this.speechIsStale = false
    this.options.onPhase('speaking')
    if (!this.taken) return
    this.taken = false
    this.options.onResumed()
  }

  /** Each call must be followed by one `onTranscribed`. */
  onSpeechEnd(): void {
    this.speaking = false
    this.transcribing++
    if (this.speechIsStale) this.stale++
    this.speechIsStale = false
    this.options.onPhase('transcribing')
  }

  /** Without an utterance, the speech was noise or its transcription failed. */
  onTranscribed(utterance?: Utterance): void {
    this.transcribing--
    if (this.stale > 0) this.stale--
    else if (utterance) this.utterances.push(utterance)
    if (this.speaking || this.transcribing > 0) return
    const question = this.complete()
    this.options.onPhase(question ? 'asked' : 'silent')
    if (question) this.options.onComplete(question)
  }

  /** Whether the next transcription to arrive is from before `reset`, and will be dropped. */
  get isDropping(): boolean {
    return this.stale > 0
  }

  /** The question to answer now, if it is complete. */
  take(): Question | undefined {
    const question = this.complete()
    this.taken = question !== undefined
    return question
  }

  /** The question taken is settled (its answer started or never will): what follows is a new one. */
  release(): void {
    if (!this.taken) return
    this.taken = false
    this.utterances = []
  }

  /**
   * Forgets everything said so far. Transcriptions arrive in order, so the ones still queued, and
   * the speech not ended yet, are the next to arrive.
   */
  reset(): void {
    this.taken = false
    this.utterances = []
    this.stale = this.transcribing
    this.speechIsStale = this.speaking
  }

  private complete(): Question | undefined {
    const last = this.utterances.at(-1)
    if (!last || this.speaking || this.transcribing > 0) return undefined
    return {
      transcript: this.utterances.map(({ text }) => text).join(' '),
      endedAt: last.endedAt,
    }
  }
}
