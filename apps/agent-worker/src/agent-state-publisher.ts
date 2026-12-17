import type { Room } from '@livekit/rtc-node'
import { createLogger } from '@monibot/logger'
import { AGENT_STATE_TOPIC, type AgentState, type AgentStateEvent } from '@monibot/types'

const logger = createLogger('AgentStatePublisher')
const encoder = new TextEncoder()

/** Delivers one event to the session's page. */
export type AgentEventTransport = (event: AgentStateEvent) => Promise<unknown>

/** Transport for pages connected to the LiveKit room (direct LiveKit sessions). */
export function dataChannelTransport(room: Room): AgentEventTransport {
  return async (event) =>
    room.localParticipant?.publishData(encoder.encode(JSON.stringify(event)), {
      reliable: true,
      topic: AGENT_STATE_TOPIC,
    })
}

/** Publishes `AgentStateEvent`s through one transport, in order, never blocking the caller. */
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
