import type { AgentEventDelivery, AgentSpeechEvent, AgentStateEvent } from '@monibot/types'
import { sessionEventHub } from '../lib/session-event-hub'

/** Relays an event from the worker to the pages watching the session. */
export function publishAgentEvent(sessionId: string, event: AgentStateEvent): AgentEventDelivery {
  return { listeners: sessionEventHub.publishAgentState(sessionId, event) }
}

/** Relays what MoniBot has said so far. Nothing of it is kept. */
export function publishAgentSpeech(sessionId: string, event: AgentSpeechEvent): AgentEventDelivery {
  return { listeners: sessionEventHub.publishAgentSpeech(sessionId, event) }
}
