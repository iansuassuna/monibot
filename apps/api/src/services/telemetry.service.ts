import { discardedTurns, getDb, interactionLogs } from '@monibot/db'
import type {
  DiscardedTurn,
  DiscardedTurnCreate,
  InteractionLog,
  InteractionLogCreate,
} from '@monibot/types'
import { HttpError } from '../lib/http-error'
import { getSessionRow } from './sessions.service'

/** Persists one voice turn reported by the agent worker. */
export async function recordInteraction(input: InteractionLogCreate): Promise<InteractionLog> {
  const session = await getSessionRow(input.sessionId)
  if (!session.ragEnabled && (input.ragLatencyMs !== 0 || input.retrievedChunks.length > 0)) {
    throw new HttpError(
      422,
      'VALIDATION_ERROR',
      'Session has ragEnabled = false: ragLatencyMs must be 0 and retrievedChunks empty'
    )
  }

  const [row] = await getDb().insert(interactionLogs).values(input).returning()
  if (!row) throw new Error('Insert into interaction_logs returned no row')
  return { ...row, createdAt: row.createdAt.toISOString() }
}

/** Persists a voice turn that could not be measured, apart from the valid ones. */
export async function recordDiscardedTurn(input: DiscardedTurnCreate): Promise<DiscardedTurn> {
  await getSessionRow(input.sessionId)
  const [row] = await getDb().insert(discardedTurns).values(input).returning()
  if (!row) throw new Error('Insert into discarded_turns returned no row')
  return { ...row, createdAt: row.createdAt.toISOString() }
}
