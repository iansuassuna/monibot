import type { AgentEventDelivery, AgentStateEvent } from '@monibot/types'
import { sessionEventHub } from '../lib/session-event-hub'

type AgentEventListener = (event: AgentStateEvent) => void

/**
 * Watchers of `GET /sessions/:id/agent-events`, the stream of pages from before
 * `GET /sessions/:id/events`. Kept in memory: the events are only of interest while live (the
 * research record is `interaction_logs`).
 */
const listenersBySession = new Map<string, Set<AgentEventListener>>()

/** Relays an event from the worker to the pages watching the session, on either stream. */
export function publishAgentEvent(sessionId: string, event: AgentStateEvent): AgentEventDelivery {
  const listeners = listenersBySession.get(sessionId)
  for (const listener of listeners ?? []) listener(event)
  const watchers = sessionEventHub.publishAgentState(sessionId, event)
  return { listeners: watchers + (listeners?.size ?? 0) }
}

/** Registers `listener` for the session's events; returns the unsubscribe function. */
export function subscribeAgentEvents(sessionId: string, listener: AgentEventListener): () => void {
  const listeners = listenersBySession.get(sessionId) ?? new Set<AgentEventListener>()
  listeners.add(listener)
  listenersBySession.set(sessionId, listeners)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) listenersBySession.delete(sessionId)
  }
}
