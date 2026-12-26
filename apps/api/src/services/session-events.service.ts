import { getDb, sessionParticipants } from '@monibot/db'
import type { AgentPresenceResult, AgentPresenceState, SessionEvent } from '@monibot/types'
import { eq, min } from 'drizzle-orm'
import { type SessionRecord, sessionEventHub } from '../lib/session-event-hub'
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

/** Handles a presence report of the worker, telling the pages when MoniBot arrives or leaves. */
export function reportAgentPresence(
  sessionId: string,
  state: AgentPresenceState
): AgentPresenceResult {
  sessionEventHub.reportAgentPresence(sessionId, state)
  return { present: sessionEventHub.isAgentPresent(sessionId) }
}
