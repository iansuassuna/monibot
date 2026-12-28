import {
  discardedTurns,
  getDb,
  interactionLogs,
  tutoringSessions,
  userEvaluations,
} from '@monibot/db'
import {
  type AnalyticsQuery,
  type AnalyticsResponse,
  type ConditionAnalytics,
  latencyMetricsOf,
  type MetricSummary,
} from '@monibot/types'
import { count, countDistinct, eq, sql } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'

const summarize = (column: AnyPgColumn) => ({
  mean: sql<number>`coalesce(avg(${column}), 0)`.mapWith(Number),
  p50: sql<number>`coalesce(percentile_cont(0.5) within group (order by ${column}), 0)`.mapWith(
    Number
  ),
  p95: sql<number>`coalesce(percentile_cont(0.95) within group (order by ${column}), 0)`.mapWith(
    Number
  ),
  stdDev: sql<number>`coalesce(stddev_samp(${column}), 0)`.mapWith(Number),
})

const conditionKey = (ragEnabled: boolean, avatarEnabled: boolean) =>
  `${ragEnabled}:${avatarEnabled}`

const DESIGN_CELLS = [
  { ragEnabled: true, avatarEnabled: true },
  { ragEnabled: true, avatarEnabled: false },
  { ragEnabled: false, avatarEnabled: true },
  { ragEnabled: false, avatarEnabled: false },
] as const

/**
 * Mean, p50, p95, and sample standard deviation of every latency metric and questionnaire
 * score, for each cell of the ragEnabled × avatarEnabled design. Always returns all four cells.
 * Sessions whose students saw their words live are another cohort, asked for with `sttMode`.
 */
export async function getAnalytics({ sttMode }: AnalyticsQuery): Promise<AnalyticsResponse> {
  const db = getDb()
  // As `sttModeOf`: the session keeps its pipeline from its creation on.
  const inMode = sql`coalesce(${tutoringSessions.pipeline}->'config'->'stt'->>'mode', 'batch') = ${sttMode}`

  const [sessionCounts, latencyRows, discardedCounts, evaluationRows] = await Promise.all([
    db
      .select({
        ragEnabled: tutoringSessions.ragEnabled,
        avatarEnabled: tutoringSessions.avatarEnabled,
        sessionCount: count(),
      })
      .from(tutoringSessions)
      .where(inMode)
      .groupBy(tutoringSessions.ragEnabled, tutoringSessions.avatarEnabled),
    db
      .select({
        ragEnabled: tutoringSessions.ragEnabled,
        avatarEnabled: tutoringSessions.avatarEnabled,
        turnCount: count(),
        firstPartialCount: count(interactionLogs.sttFirstPartialMs),
        sttLatencyMs: summarize(interactionLogs.sttLatencyMs),
        sttFirstPartialMs: summarize(interactionLogs.sttFirstPartialMs),
        sttFinalizationMs: summarize(interactionLogs.sttFinalizationMs),
        ragLatencyMs: summarize(interactionLogs.ragLatencyMs),
        llmTtftMs: summarize(interactionLogs.llmTtftMs),
        llmTotalLatencyMs: summarize(interactionLogs.llmTotalLatencyMs),
        ttsLatencyMs: summarize(interactionLogs.ttsLatencyMs),
        totalE2eLatencyMs: summarize(interactionLogs.totalE2eLatencyMs),
      })
      .from(interactionLogs)
      .innerJoin(tutoringSessions, eq(interactionLogs.sessionId, tutoringSessions.id))
      .where(inMode)
      .groupBy(tutoringSessions.ragEnabled, tutoringSessions.avatarEnabled),
    db
      .select({
        ragEnabled: tutoringSessions.ragEnabled,
        avatarEnabled: tutoringSessions.avatarEnabled,
        discardedTurnCount: count(),
      })
      .from(discardedTurns)
      .innerJoin(tutoringSessions, eq(discardedTurns.sessionId, tutoringSessions.id))
      .where(inMode)
      .groupBy(tutoringSessions.ragEnabled, tutoringSessions.avatarEnabled),
    db
      .select({
        ragEnabled: tutoringSessions.ragEnabled,
        avatarEnabled: tutoringSessions.avatarEnabled,
        evaluationCount: countDistinct(userEvaluations.id),
        susScore: summarize(userEvaluations.susCalculatedScore),
        tamPerceivedUsefulness: summarize(userEvaluations.tamPerceivedUsefulness),
        tamPerceivedEaseOfUse: summarize(userEvaluations.tamPerceivedEaseOfUse),
      })
      .from(userEvaluations)
      .innerJoin(tutoringSessions, eq(userEvaluations.sessionId, tutoringSessions.id))
      .where(inMode)
      .groupBy(tutoringSessions.ragEnabled, tutoringSessions.avatarEnabled),
  ])

  const index = <T extends { ragEnabled: boolean; avatarEnabled: boolean }>(rows: T[]) =>
    new Map(rows.map((row) => [conditionKey(row.ragEnabled, row.avatarEnabled), row]))
  const sessionsByCell = index(sessionCounts)
  const latencyByCell = index(latencyRows)
  const discardedByCell = index(discardedCounts)
  const evaluationsByCell = index(evaluationRows)

  const metrics = latencyMetricsOf(sttMode)
  const conditions = DESIGN_CELLS.map(({ ragEnabled, avatarEnabled }): ConditionAnalytics => {
    const key = conditionKey(ragEnabled, avatarEnabled)
    const latency = latencyByCell.get(key)
    const evaluations = evaluationsByCell.get(key)
    const scored = (summary: MetricSummary | undefined) =>
      evaluations && evaluations.evaluationCount > 0 && summary ? summary : null

    return {
      ragEnabled,
      avatarEnabled,
      sessionCount: sessionsByCell.get(key)?.sessionCount ?? 0,
      turnCount: latency?.turnCount ?? 0,
      discardedTurnCount: discardedByCell.get(key)?.discardedTurnCount ?? 0,
      latency: latency
        ? Object.fromEntries(
            metrics
              .filter((metric) => metric !== 'sttFirstPartialMs' || latency.firstPartialCount > 0)
              .map((metric) => [metric, latency[metric]])
          )
        : null,
      firstPartialCount: latency?.firstPartialCount ?? 0,
      evaluationCount: evaluations?.evaluationCount ?? 0,
      susScore: scored(evaluations?.susScore),
      tamPerceivedUsefulness: scored(evaluations?.tamPerceivedUsefulness),
      tamPerceivedEaseOfUse: scored(evaluations?.tamPerceivedEaseOfUse),
    }
  })

  return { sttMode, conditions, generatedAt: new Date().toISOString() }
}
