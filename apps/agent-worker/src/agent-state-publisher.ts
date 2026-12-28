import { createLogger } from '@monibot/logger'
import type { AgentSpeechEvent, AgentState, AgentStateEvent } from '@monibot/types'
import type { SpokenText } from './live-speech'

const logger = createLogger('AgentStatePublisher')

/** Delivers one event to the session's page. */
export interface AgentEventTransport {
  sendState: (event: AgentStateEvent) => Promise<unknown>
  sendSpeech: (event: AgentSpeechEvent) => Promise<unknown>
}

/** Publishes MoniBot's states and words in order, never blocking the caller. */
export class AgentStatePublisher {
  private current: AgentState = 'idle'
  private queue: Promise<void> = Promise.resolve()
  /** Words in the queue that newer ones of the same speech may still replace. */
  private waiting: { event: AgentSpeechEvent } | undefined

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

  /** On a slow network the words wait together instead of piling up. */
  publishSpeech(spoken: SpokenText): void {
    const event: AgentSpeechEvent = { ...spoken, at: Date.now() }
    if (this.waiting?.event.speechId === event.speechId) {
      this.waiting.event = event
      return
    }
    const slot = { event }
    this.waiting = slot
    this.enqueue('speech', () => {
      if (this.waiting === slot) this.waiting = undefined
      return this.transport.sendSpeech(slot.event)
    })
  }

  private enqueue(kind: AgentState | 'speech', send: () => Promise<unknown>): void {
    this.queue = this.queue.then(send).then(
      () => undefined,
      (error: unknown) => logger.warn('Failed to publish an agent event', { kind, error })
    )
  }
}
