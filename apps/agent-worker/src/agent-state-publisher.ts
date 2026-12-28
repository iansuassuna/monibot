import { createLogger } from '@monibot/logger'
import type {
  AgentSpeechEvent,
  AgentState,
  AgentStateEvent,
  StudentSpeechEvent,
} from '@monibot/types'
import type { SpokenText } from './live-speech'

const logger = createLogger('AgentStatePublisher')

/** Delivers one event to the session's page. */
export interface AgentEventTransport {
  sendState: (event: AgentStateEvent) => Promise<unknown>
  sendSpeech: (event: AgentSpeechEvent) => Promise<unknown>
  sendStudentSpeech: (event: StudentSpeechEvent) => Promise<unknown>
}

/** Publishes MoniBot's states, his words and the student's in order, never blocking the caller. */
export class AgentStatePublisher {
  private current: AgentState = 'idle'
  private queue: Promise<void> = Promise.resolve()
  /** The last words in the queue, which newer ones of the same speech may still replace. */
  private waiting: { speech: string; send: () => Promise<unknown> } | undefined

  constructor(private readonly transport: AgentEventTransport) {}

  get state(): AgentState {
    return this.current
  }

  publish(event: Omit<AgentStateEvent, 'at'>): void {
    this.current = event.state
    // Words said from here on come after this event.
    this.waiting = undefined
    const payload: AgentStateEvent = { ...event, at: Date.now() }
    this.enqueue(event.state, () => this.transport.sendState(payload))
  }

  publishSpeech(spoken: SpokenText): void {
    const event: AgentSpeechEvent = { ...spoken, at: Date.now() }
    this.enqueueWords(event.speechId, () => this.transport.sendSpeech(event))
  }

  publishStudentSpeech(words: Omit<StudentSpeechEvent, 'at'>): void {
    const event: StudentSpeechEvent = { ...words, at: Date.now() }
    this.enqueueWords('student', () => this.transport.sendStudentSpeech(event))
  }

  /** On a slow network the words wait together instead of piling up. */
  private enqueueWords(speech: string, send: () => Promise<unknown>): void {
    if (this.waiting?.speech === speech) {
      this.waiting.send = send
      return
    }
    const slot = { speech, send }
    this.waiting = slot
    this.enqueue('speech', () => {
      if (this.waiting === slot) this.waiting = undefined
      return slot.send()
    })
  }

  private enqueue(kind: AgentState | 'speech', send: () => Promise<unknown>): void {
    this.queue = this.queue.then(send).then(
      () => undefined,
      (error: unknown) => logger.warn('Failed to publish an agent event', { kind, error })
    )
  }
}
