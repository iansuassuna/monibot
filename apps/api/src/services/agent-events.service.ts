import type { AgentEventDelivery, AgentStateEvent } from '@monibot/types'
import { sessionEventHub } from '../lib/session-event-hub'

/** Relays an event from the worker to the pages watching the session. */
export function publishAgentEvent(sessionId: string, event: AgentStateEvent): AgentEventDelivery {
  return { listeners: sessionEventHub.publishAgentState(sessionId, event) }
}
