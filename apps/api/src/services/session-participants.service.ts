import { getDb, sessionParticipants, users } from '@monibot/db'
import type { MatrixCallMemberEvent, SessionParticipant } from '@monibot/types'
import { asc, eq } from 'drizzle-orm'
import { env } from '../env'
import { studentMatrixUserId } from '../lib/matrix-rtc'
import { sessionEventHub } from '../lib/session-event-hub'

/** The web account behind a Matrix one. Its id is a hash of the web user's, so it cannot be read back. */
async function findUserIdByMatrixId(matrixUserId: string): Promise<string | undefined> {
  const rows = await getDb().select({ id: users.id }).from(users)
  return rows.find(({ id }) => studentMatrixUserId(id, env.MATRIX_BOT_USER_ID) === matrixUserId)?.id
}

/**
 * Records who joined a session's call. Only the first time counts: leaving and coming back, or an
 * event the homeserver resends, changes nothing. Returns whether the member has a web account.
 */
export async function recordParticipant(
  sessionId: string,
  { sender, origin_server_ts }: MatrixCallMemberEvent
): Promise<boolean> {
  const userId = await findUserIdByMatrixId(sender)
  if (!userId) return false
  await getDb()
    .insert(sessionParticipants)
    .values({ sessionId, userId, joinedAt: new Date(origin_server_ts) })
    .onConflictDoNothing({ target: [sessionParticipants.sessionId, sessionParticipants.userId] })
  sessionEventHub.publishStudentJoined(sessionId, new Date(origin_server_ts))
  return true
}

export async function listParticipants(): Promise<SessionParticipant[]> {
  const rows = await getDb()
    .select({
      sessionId: sessionParticipants.sessionId,
      userId: sessionParticipants.userId,
      name: users.name,
      joinedAt: sessionParticipants.joinedAt,
    })
    .from(sessionParticipants)
    .leftJoin(users, eq(sessionParticipants.userId, users.id))
    .orderBy(asc(sessionParticipants.joinedAt))
  return rows.map((row) => ({ ...row, joinedAt: row.joinedAt.toISOString() }))
}
