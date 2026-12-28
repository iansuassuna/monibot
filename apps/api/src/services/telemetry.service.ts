import { discardedTurns, getDb, interactionLogs } from '@monibot/db'
import {
  type DiscardedTurn,
  type DiscardedTurnCreate,
  type InteractionLog,
  type InteractionLogCreate,
  sttModeOf,
} from '@monibot/types'
import { and, eq } from 'drizzle-orm'
import { HttpError } from '../lib/http-error'
import { getSessionRow } from './sessions.service'

/**
 * Persists one voice turn reported by the agent worker. The worker resends a turn whose response it
 * did not get, so one already recorded is returned as it is.
 */
export async function recordInteraction(input: InteractionLogCreate): Promise<InteractionLog> {
  const session = await getSessionRow(input.sessionId)
  if (!session.ragEnabled && (input.ragLatencyMs !== 0 || input.retrievedChunks.length > 0)) {
    throw new HttpError(
      422,
      'VALIDATION_ERROR',
      'Session has ragEnabled = false: ragLatencyMs must be 0 and retrievedChunks empty'
    )
  }

  const mode = sttModeOf(session.pipeline)
  if ((input.sttFinalizationMs !== null) !== (mode === 'streaming')) {
    throw new HttpError(
      422,
      'VALIDATION_ERROR',
      `The session's transcription mode is ${mode}: the turn has the measurements of the other`
    )
  }

  const db = getDb()
  const { sessionId, turnId } = interactionLogs
  const [inserted] = await db
    .insert(interactionLogs)
    .values(input)
    .onConflictDoNothing({ target: [sessionId, turnId] })
    .returning()
  const row =
    inserted ??
    (await db.query.interactionLogs.findFirst({
      where: and(eq(sessionId, input.sessionId), eq(turnId, input.turnId)),
    }))
  if (!row) throw new Error('Insert into interaction_logs returned no row')
  return { ...row, createdAt: row.createdAt.toISOString() }
}

/** Persists a voice turn that could not be measured, apart from the valid ones; once, like them. */
export async function recordDiscardedTurn(input: DiscardedTurnCreate): Promise<DiscardedTurn> {
  await getSessionRow(input.sessionId)
  const db = getDb()
  const { sessionId, turnId } = discardedTurns
  const [inserted] = await db
    .insert(discardedTurns)
    .values(input)
    .onConflictDoNothing({ target: [sessionId, turnId] })
    .returning()
  const row =
    inserted ??
    (await db.query.discardedTurns.findFirst({
      where: and(eq(sessionId, input.sessionId), eq(turnId, input.turnId)),
    }))
  if (!row) throw new Error('Insert into discarded_turns returned no row')
  return { ...row, createdAt: row.createdAt.toISOString() }
}
