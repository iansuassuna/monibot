import { createLogger } from '@monibot/logger'
import type { AgentState, AgentStateEvent } from '@monibot/types'

const logger = createLogger('AgentStatePublisher')

/** Delivers one event to the session's page. */
export type AgentEventTransport = (event: AgentStateEvent) => Promise<unknown>

/** Publishes `AgentStateEvent`s in order, never blocking the caller. */
export class AgentStatePublisher {
  private current: AgentState = 'idle'
  private queue: Promise<void> = Promise.resolve()

  constructor(private readonly send: AgentEventTransport) {}

  get state(): AgentState {
    return this.current
  }

  publish(event: Omit<AgentStateEvent, 'at'>): void {
    this.current = event.state
    const payload: AgentStateEvent = { ...event, at: Date.now() }
    this.queue = this.queue
      .then(() => this.send(payload))
      .then(
        () => undefined,
        (error: unknown) =>
          logger.warn('Failed to publish agent state', { state: event.state, error })
      )
  }
}
