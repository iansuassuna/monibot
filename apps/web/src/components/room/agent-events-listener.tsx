'use client'

import { createLogger } from '@monibot/logger'
import {
  type SessionEventType,
  type StudentSession,
  sessionEventSchemas,
  type TutoringSessionStatus,
} from '@monibot/types'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useEffectEvent } from 'react'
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

interface AgentEventsListenerProps {
  sessionId: string
  /** MoniBot left the call, or was not in it when the stream (re)connected. */
  onAgentAbsent: () => void
}

/**
 * Follows the session's live events from the API's SSE stream: a page that embeds Element Call is
 * not in the LiveKit room, so it cannot read the DataChannel. MoniBot's states and presence go to the
 * agent-state store; the session's status goes to its cached summary. `EventSource` reconnects by
 * itself (e.g. when the API restarts) and then receives the current state again.
 */
export function AgentEventsListener({ sessionId, onAgentAbsent }: AgentEventsListenerProps) {
  const applyEvent = useAgentStateStore((state) => state.applyEvent)
  const applySpeech = useAgentStateStore((state) => state.applySpeech)
  const applyStudentSpeech = useAgentStateStore((state) => state.applyStudentSpeech)
  const applyPresence = useAgentStateStore((state) => state.applyPresence)
  const reset = useAgentStateStore((state) => state.reset)
  const queryClient = useQueryClient()

  const reportPresence = useEffectEvent((present: boolean) => {
    applyPresence(present)
    if (!present) onAgentAbsent()
  })

  // Subscribing to a server stream is a sync with an external system.
  useEffect(() => {
    const url = rpc.api.sessions[':id'].events.$url({ param: { id: sessionId } })
    const source = new EventSource(url, { withCredentials: true })
    const queryKey = sessionKeys.summary(sessionId)
    const updateStatus = (status: TutoringSessionStatus) =>
      queryClient.setQueryData<StudentSession>(
        queryKey,
        (summary) => summary && { ...summary, status }
      )
    // Not refetched at once: a failure would replace the page with an error.
    const expireSummary = () =>
      void queryClient.invalidateQueries({ queryKey, refetchType: 'none' })
    const finish = () => {
      // The server closes the stream too, and `EventSource` would reconnect to it forever.
      source.close()
      updateStatus('ended')
      expireSummary()
    }
    source.addEventListener('snapshot', (message) => {
      const snapshot = parseEvent('snapshot', sessionEventSchemas.snapshot, message)
      if (snapshot?.agentState) applyEvent(snapshot.agentState)
      if (snapshot?.status === 'ended') finish()
      else if (snapshot) {
        updateStatus(snapshot.status)
        reportPresence(snapshot.agentPresent)
      }
    })
    source.addEventListener('agent-presence', (message) => {
      const event = parseEvent('agent-presence', sessionEventSchemas['agent-presence'], message)
      if (event) reportPresence(event.present)
    })
    source.addEventListener('agent-state', (message) => {
      const event = parseEvent('agent-state', sessionEventSchemas['agent-state'], message)
      if (event) applyEvent(event)
    })
    source.addEventListener('agent-speech', (message) => {
      const event = parseEvent('agent-speech', sessionEventSchemas['agent-speech'], message)
      if (event) applySpeech(event)
    })
    source.addEventListener('student-speech', (message) => {
      const event = parseEvent('student-speech', sessionEventSchemas['student-speech'], message)
      if (event) applyStudentSpeech(event)
    })
    source.addEventListener('ended', finish)
    return () => {
      source.close()
      // The session became active during the call, and no event says so.
      expireSummary()
      // Now, not at the next start: another session's room would render with this one's state.
      reset()
    }
  }, [sessionId, applyEvent, applySpeech, applyStudentSpeech, reset, queryClient])

  return null
}
