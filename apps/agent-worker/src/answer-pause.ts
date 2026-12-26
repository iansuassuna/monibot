import type { SpeechPhase } from './question-assembler'

interface AnswerPauseOptions {
  /** The session's audio output, if any. */
  output: () => { pause: () => void; resume: () => void } | null
  /** An answer held here is being heard again. */
  onPlaying: () => void
}

/**
 * Keeps an answer paused while what the student said over it is transcribed. The SDK pauses it, but
 * takes the speech for noise and plays on if no transcript comes within 2 s, which a slow
 * transcription exceeds: MoniBot would talk over the student's question.
 */
export class AnswerPause {
  private transcriptPending = false
  private held = false

  constructor(private readonly options: AnswerPauseOptions) {}

  get isHeld(): boolean {
    return this.held
  }

  /** Whether an answer resumed now would be held. */
  get isTranscriptPending(): boolean {
    return this.transcriptPending
  }

  /** The SDK has just resumed the answer it had paused. */
  onResumed(): void {
    if (!this.transcriptPending) return
    this.held = true
    this.options.output()?.pause()
  }

  onPhase(phase: SpeechPhase): void {
    this.transcriptPending = phase === 'speaking' || phase === 'transcribing'
    if (this.transcriptPending || !this.held) return
    this.held = false
    // After a question the answer stays paused: its transcript makes the SDK cancel it, and a lost
    // one makes MoniBot ask for it again.
    if (phase === 'asked' || phase === 'lost') return
    this.options.output()?.resume()
    this.options.onPlaying()
  }

  /** The student left: nothing they said decides about an answer any more. */
  reset(): void {
    this.transcriptPending = false
    this.held = false
  }
}
