/** One stretch of speech between two pauses, transcribed. */
interface Utterance {
  text: string
  /** Wall-clock ms when the student stopped speaking. */
  endedAt: number
  /**
   * Set when it was transcribed during the speech: from its start to its first words, `null` when
   * they came only with the final text.
   */
  live?: { firstPartialMs: number | null }
}

export interface Question {
  transcript: string
  /** Wall-clock ms when the student stopped speaking for the last time. */
  endedAt: number
  /** Part of what the student said could not be transcribed. */
  incomplete?: true
  /** Live transcription only: see `sttFirstPartialMs` and `sttFinalizationMs`. */
  live?: { firstPartialMs: number | null; finalizationMs: number }
}

/**
 * Where the student's speech is: `transcribing` once they are silent and words are still missing,
 * then `asked` with a complete question, `silent` when it was only noise, or `lost` when nothing
 * could be transcribed.
 */
export type SpeechPhase = 'speaking' | 'transcribing' | 'asked' | 'silent' | 'lost'

/** A stretch of speech whose final text has not arrived, with its words so far. */
export interface PendingSpeech {
  partial: string
}

interface QuestionAssemblerOptions {
  onComplete: (question: Question) => void
  /** The student went on speaking after `take`, before the answer started. */
  onResumed: () => void
  onPhase: (phase: SpeechPhase) => void
  /** Everything said so far of the question, as it is transcribed; empty when nothing is left. */
  onCaption?: (text: string) => void
  /** Wall-clock ms. */
  now?: () => number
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
  /** Words of the question being assembled were lost. */
  private incomplete = false
  /** Transcriptions queued from before `reset`: their words are dropped. */
  private stale = 0
  private speechIsStale = false
  /** From the oldest to the one being spoken. */
  private pending: PendingSpeech[] = []
  private caption = ''
  /** Wall-clock ms when the last transcription arrived. */
  private settledAt = 0

  constructor(private readonly options: QuestionAssemblerOptions) {}

  /** Returns what `onPartial` takes to add words to this speech. */
  onSpeechStart(): PendingSpeech {
    const speech: PendingSpeech = { partial: '' }
    this.pending.push(speech)
    this.speaking = true
    this.speechIsStale = false
    this.options.onPhase('speaking')
    if (this.taken) {
      this.taken = false
      this.options.onResumed()
    }
    return speech
  }

  /** Words of a speech before its end. Each call replaces the ones before. */
  onPartial(speech: PendingSpeech, text: string): void {
    // Settled already, or from before `reset`.
    if (!this.pending.includes(speech)) return
    speech.partial = text.trim()
    this.showCaption()
  }

  /** Each call must be followed by one `onTranscribed`. */
  onSpeechEnd(): void {
    this.speaking = false
    this.transcribing++
    if (this.speechIsStale) this.stale++
    this.speechIsStale = false
    this.options.onPhase('transcribing')
  }

  /** Without an utterance, the speech was noise; `lost` when its transcription failed. */
  onTranscribed(utterance?: Utterance | 'lost'): void {
    this.transcribing--
    this.settledAt = (this.options.now ?? Date.now)()
    if (this.stale > 0) this.stale--
    else {
      this.pending.shift()
      if (utterance === 'lost') this.incomplete = true
      else if (utterance) this.utterances.push(utterance)
    }
    if (this.speaking || this.transcribing > 0) {
      this.showCaption()
      return
    }
    const question = this.complete()
    if (question) {
      // The page gets the final text with the question.
      this.caption = ''
      this.options.onPhase('asked')
      this.options.onComplete(question)
      return
    }
    const lost = this.incomplete
    this.incomplete = false
    this.showCaption()
    this.options.onPhase(lost ? 'lost' : 'silent')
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
    this.incomplete = false
  }

  /**
   * Forgets everything said so far. Transcriptions arrive in order, so the ones still queued, and
   * the speech not ended yet, are the next to arrive.
   */
  reset(): void {
    this.taken = false
    this.utterances = []
    this.incomplete = false
    this.stale = this.transcribing
    this.speechIsStale = this.speaking
    this.pending = []
    this.showCaption()
  }

  private showCaption(): void {
    // Without words before the end there is nothing to follow: the question comes whole.
    const isLive = this.caption !== '' || this.pending.some(({ partial }) => partial)
    const text = [...this.utterances, ...this.pending.map(({ partial }) => ({ text: partial }))]
      .flatMap(({ text }) => text || [])
      .join(' ')
    if (!isLive || text === this.caption) return
    this.caption = text
    this.options.onCaption?.(text)
  }

  private complete(): Question | undefined {
    const last = this.utterances.at(-1)
    if (!last || this.speaking || this.transcribing > 0) return undefined
    return {
      transcript: this.utterances.map(({ text }) => text).join(' '),
      endedAt: last.endedAt,
      ...(this.incomplete && { incomplete: true }),
      ...(last.live && {
        live: {
          firstPartialMs:
            this.utterances.find(({ live }) => typeof live?.firstPartialMs === 'number')?.live
              ?.firstPartialMs ?? null,
          finalizationMs: this.settledAt - last.endedAt,
        },
      }),
    }
  }
}
