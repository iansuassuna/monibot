'use client'

import { createLogger } from '@monibot/logger'
import { type SessionEventType, type StudentSession, sessionEventSchemas } from '@monibot/types'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import type { z } from 'zod'
import { sessionKeys } from '@/hooks/queries/sessions'
import { rpc } from '@/lib/rpc'
import { useAgentStateStore } from '@/stores/agent-state-store'

const logger = createLogger('AgentEventsListener')

/** Payload of an SSE message, or `undefined` (logged) when it does not follow its contract. */
function parseEvent<Payload>(
  type: SessionEventType,
  schema: z.ZodType<Payload>,
  { data }: MessageEvent<string>
): Payload | undefined {
  let payload: unknown
  try {
    payload = JSON.parse(data)
  } catch {
    logger.warn('Discarded non-JSON session event', { type })
    return undefined
  }
  const parsed = schema.safeParse(payload)
  if (parsed.success) return parsed.data
  logger.warn('Discarded malformed session event', { type, issues: parsed.error.issues })
  return undefined
}

/**
 * Follows the session's live events from the API's SSE stream: a page that embeds Element Call is
 * not in the LiveKit room, so it cannot read the DataChannel. MoniBot's states go to the
 * agent-state store; the end of the session goes to its cached summary. `EventSource` reconnects by
 * itself (e.g. when the API restarts) and then receives the current state again.
 */
export function AgentEventsListener({ sessionId }: { sessionId: string }) {
  const applyEvent = useAgentStateStore((state) => state.applyEvent)
  const reset = useAgentStateStore((state) => state.reset)
  const queryClient = useQueryClient()

  // Subscribing to a server stream is a sync with an external system.
  useEffect(() => {
    reset()
    const url = rpc.api.sessions[':id'].events.$url({ param: { id: sessionId } })
    const source = new EventSource(url, { withCredentials: true })
    const finish = () => {
      // The server closes the stream too, and `EventSource` would reconnect to it forever.
      source.close()
      const queryKey = sessionKeys.summary(sessionId)
      queryClient.setQueryData<StudentSession>(
        queryKey,
        (summary) => summary && { ...summary, status: 'ended' }
      )
      // Not refetched at once: a failure would replace the notice with an error.
      void queryClient.invalidateQueries({ queryKey, refetchType: 'none' })
    }
    source.addEventListener('snapshot', (message) => {
      const snapshot = parseEvent('snapshot', sessionEventSchemas.snapshot, message)
      if (snapshot?.agentState) applyEvent(snapshot.agentState)
      if (snapshot?.status === 'ended') finish()
    })
    source.addEventListener('agent-state', (message) => {
      const event = parseEvent('agent-state', sessionEventSchemas['agent-state'], message)
      if (event) applyEvent(event)
    })
    source.addEventListener('ended', finish)
    return () => source.close()
  }, [sessionId, applyEvent, reset, queryClient])

  return null
}
