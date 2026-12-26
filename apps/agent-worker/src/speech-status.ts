import type { AgentStatePublisher } from './agent-state-publisher'
import type { SpeechPhase } from './question-assembler'

/** A transcription that ends sooner is not shown: the status would only flash. */
const UNDERSTANDING_DELAY_MS = 300

/**
 * Tells the page what becomes of the student's speech, from its end to the start of the answer.
 * It depends on phases, not on the transcription model: one that transcribes during the speech has
 * little left to do at its end, so `understanding` hardly ever shows.
 */
export class SpeechStatus {
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(
    private readonly publisher: Pick<AgentStatePublisher, 'state' | 'publish'>,
    private readonly delayMs = UNDERSTANDING_DELAY_MS
  ) {}

  onPhase(phase: SpeechPhase): void {
    clearTimeout(this.timer)
    switch (phase) {
      case 'speaking':
        this.publisher.publish({ state: 'listening' })
        break
      case 'transcribing':
        this.timer = setTimeout(() => {
          // Otherwise the student left, or an answer they spoke over is playing on.
          if (this.publisher.state === 'listening')
            this.publisher.publish({ state: 'understanding' })
        }, this.delayMs)
        break
      case 'silent':
      case 'lost':
        if (isHearingStudent(this.publisher.state)) this.publisher.publish({ state: 'idle' })
        break
      case 'asked':
        // The answer publishes its own states.
        break
    }
  }
}

/** Whether the last thing the page was told is about the student's speech, not an answer. */
export function isHearingStudent(state: AgentStatePublisher['state']): boolean {
  return state === 'listening' || state === 'understanding'
}
