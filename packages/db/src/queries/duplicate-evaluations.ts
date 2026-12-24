import { count, gt, isNotNull, sql } from 'drizzle-orm'
import type { DbExecutor } from '../client'
import { userEvaluations } from '../schema'

export interface DuplicateEvaluations {
  sessionId: string
  userId: string | null
  /** Oldest first. */
  evaluationIds: string[]
}

/** Evaluations of the same session by the same student; none in a database without tables yet. */
export async function findDuplicateEvaluations(db: DbExecutor): Promise<DuplicateEvaluations[]> {
  const [table] = await db.execute<{ exists: boolean }>(
    sql`select to_regclass('public.user_evaluations') is not null as "exists"`
  )
  if (!table?.exists) return []
  return db
    .select({
      sessionId: userEvaluations.sessionId,
      userId: userEvaluations.userId,
      evaluationIds: sql<
        string[]
      >`array_agg(${userEvaluations.id} order by ${userEvaluations.createdAt})`,
    })
    .from(userEvaluations)
    .where(isNotNull(userEvaluations.userId))
    .groupBy(userEvaluations.sessionId, userEvaluations.userId)
    .having(gt(count(), 1))
}
