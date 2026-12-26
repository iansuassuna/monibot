import { createLogger } from '@monibot/logger'

const logger = createLogger('RepeatRequest')

export const REPEAT_REQUEST =
  'Desculpe, não consegui ouvir a sua pergunta. Pode repetir, por favor?'

/** The part used of the SDK's `SpeechHandle`. */
interface Speech {
  done: () => boolean
  interrupt: () => unknown
}

/** Asks the student to repeat a question whose transcription failed. It answers no turn. */
export class RepeatRequest {
  private speech: Speech | undefined
  private isHeard = false

  /** `say` speaks the text without adding it to what the LLM reads. */
  constructor(private readonly say: (text: string) => Speech) {}

  ask(): void {
    this.isHeard = false
    try {
      this.speech = this.say(REPEAT_REQUEST)
    } catch (error) {
      this.speech = undefined
      logger.debug('No voice session to ask in', { error })
    }
  }

  /** Whether what MoniBot says now is the request, not an answer. */
  get isCurrent(): boolean {
    return this.speech?.done() === false
  }

  /** The text to show when the request starts to be heard; it may start again after a noise. */
  takeText(): string | undefined {
    if (!this.isCurrent || this.isHeard) return undefined
    this.isHeard = true
    return REPEAT_REQUEST
  }

  /** The student speaks before hearing the request: it would come late. */
  onStudentSpeaking(): void {
    if (this.isCurrent && !this.isHeard) this.speech?.interrupt()
    if (!this.isHeard) this.speech = undefined
  }
}
