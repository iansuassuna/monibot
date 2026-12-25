import { getDb, sessionParticipants } from '@monibot/db'
import type { AgentPresenceResult, AgentPresenceState, SessionEvent } from '@monibot/types'
import { eq, min } from 'drizzle-orm'
import { type SessionRecord, sessionEventHub } from '../lib/session-event-hub'
import { updateAgentPresence } from './matrix.service'
import { getSessionRow } from './sessions.service'

async function loadSessionRecord(sessionId: string): Promise<SessionRecord> {
  const [{ status }, [first]] = await Promise.all([
    getSessionRow(sessionId),
    getDb()
      .select({ joinedAt: min(sessionParticipants.joinedAt) })
      .from(sessionParticipants)
      .where(eq(sessionParticipants.sessionId, sessionId)),
  ])
  return { status, studentJoinedAt: first?.joinedAt?.toISOString() ?? null }
}

/**
 * Delivers the session's current state and then its events, until it ends. Returns the function
 * that stops watching.
 */
export function watchSession(
  sessionId: string,
  deliver: (event: SessionEvent) => void
): Promise<() => void> {
  return sessionEventHub.watch(sessionId, () => loadSessionRecord(sessionId), deliver)
}

/** Handles a presence report of the worker: tells the pages, then the Matrix call room. */
export function reportAgentPresence(
  sessionId: string,
  state: AgentPresenceState
): Promise<AgentPresenceResult> {
  sessionEventHub.reportAgentPresence(sessionId, state)
  return updateAgentPresence(sessionId, state)
}
