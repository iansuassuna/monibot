import { z } from 'zod'
import { isoDateTimeSchema, latencyMsSchema, uuidSchema } from './common'
import { AGENT_STATES, ANSWER_ENDINGS, TURN_DISCARD_REASONS } from './constants'
import { chunkMetadataSchema, knowledgeCategorySchema, retrievedChunkRefSchema } from './knowledge'
import { STT_MODES, type SttMode } from './pipeline-adapters'

export const agentStateSchema = z.enum(AGENT_STATES)
export type AgentState = z.infer<typeof agentStateSchema>

/** Course material behind an answer, shown beside the call. */
export const agentSourceSchema = z.object({
  documentTitle: z.string(),
  score: z.number(),
  excerpt: z.string(),
  isCode: z.boolean().default(false),
  category: knowledgeCategorySchema.optional(),
  /** Absent when the material has no pages, as in plain text files. */
  page: chunkMetadataSchema.shape.page,
})
export type AgentSource = z.infer<typeof agentSourceSchema>

/**
 * `studentTranscript` accompanies the first event of a complete question (`searching_rag` or
 * `thinking`); `sources` accompany `speaking`; `agentResponse` comes once a speech ends, with only
 * the part that was heard.
 */
export const agentStateEventSchema = z.object({
  state: agentStateSchema,
  /** Worker wall-clock time (ms since epoch) for ordering events. */
  at: z.number().int().nonnegative(),
  /** Absent when the event answers no student turn, like the greeting. */
  turnId: uuidSchema.optional(),
  studentTranscript: z.string().optional(),
  agentResponse: z.string().optional(),
  /** The speech that `agentResponse` completes, whose words the page may already show. */
  speechId: uuidSchema.optional(),
  sources: z.array(agentSourceSchema).optional(),
})
export type AgentStateEvent = z.infer<typeof agentStateEventSchema>

/** What MoniBot has said so far, sent as the voice reaches each word. Never recorded. */
export const agentSpeechEventSchema = z.object({
  speechId: uuidSchema,
  /** Worker wall-clock time (ms since epoch). */
  at: z.number().int().nonnegative(),
  /** From the beginning of the speech, so a lost event loses no words. */
  text: z.string().min(1),
})
export type AgentSpeechEvent = z.infer<typeof agentSpeechEventSchema>

/**
 * What the student has said so far of the question being asked, while it is still being transcribed.
 * It may change until the final question arrives in `studentTranscript`. Never recorded.
 */
export const studentSpeechEventSchema = z.object({
  /** Worker wall-clock time (ms since epoch). */
  at: z.number().int().nonnegative(),
  /**
   * From the beginning of the question, so a lost event loses no words. Empty and not
   * `awaitingWords`: nothing to show.
   */
  text: z.string(),
  /** How much of `text`, from its beginning, is final. The rest may still change. */
  confirmedLength: z.number().int().nonnegative().default(0),
  /** The student is saying, or has just said, something whose words have not come yet. */
  awaitingWords: z.boolean().default(false),
  /** Set when the student goes on with a question that the page already shows. */
  turnId: uuidSchema.optional(),
})
export type StudentSpeechEvent = z.infer<typeof studentSpeechEventSchema>

/** Result of relaying an agent event to the session's live viewers (SSE). */
export const agentEventDeliverySchema = z.object({
  /** Open viewer streams that received the event. */
  listeners: z.number().int().nonnegative(),
})
export type AgentEventDelivery = z.infer<typeof agentEventDeliverySchema>

/** Millisecond durations measured for one voice turn. */
export const turnLatencySchema = z.object({
  /** Requests to transcribe speech that had ended, added up. `null` with live transcription. */
  sttLatencyMs: latencyMsSchema.nullable(),
  /**
   * Live transcription: start of the speech → its first words. `null` when they came only with the
   * final text, and in every other session.
   */
  sttFirstPartialMs: latencyMsSchema.nullable().default(null),
  /**
   * Live transcription: the student stops speaking → the final text of the whole question. Starts
   * with `totalE2eLatencyMs` and is part of it. `null` in every other session.
   */
  sttFinalizationMs: latencyMsSchema.nullable().default(null),
  /** `0` when the session has `ragEnabled = false`. */
  ragLatencyMs: latencyMsSchema,
  llmTtftMs: latencyMsSchema,
  llmTotalLatencyMs: latencyMsSchema,
  /** Full synthesis of the answer's first sentence, not of the whole answer. */
  ttsLatencyMs: latencyMsSchema,
  /** End-of-speech VAD event → first audio frame published to LiveKit. */
  totalE2eLatencyMs: latencyMsSchema,
})
export type TurnLatency = z.infer<typeof turnLatencySchema>

export const answerEndingSchema = z.enum(ANSWER_ENDINGS)
export type AnswerEnding = z.infer<typeof answerEndingSchema>

const interactionLogFieldsSchema = turnLatencySchema.extend({
  /** Chosen by the worker when the turn starts: a resent turn is recorded only once. */
  turnId: uuidSchema,
  sessionId: uuidSchema,
  studentTranscript: z.string(),
  retrievedChunks: z.array(retrievedChunkRefSchema).default([]),
  /** What was played of the answer: a part of it unless `answerEnding` is `complete`. */
  agentResponse: z.string(),
  answerEnding: answerEndingSchema,
})

/** Each way of transcribing has its own measurement: a turn has one of them, never both. */
export const interactionLogCreateSchema = interactionLogFieldsSchema.refine(
  ({ sttLatencyMs, sttFinalizationMs, sttFirstPartialMs }) =>
    sttFinalizationMs === null
      ? sttLatencyMs !== null && sttFirstPartialMs === null
      : sttLatencyMs === null,
  { path: ['sttLatencyMs'], message: 'A turn has the measurements of one transcription mode' }
)
export type InteractionLogCreate = z.infer<typeof interactionLogCreateSchema>

export const interactionLogSchema = interactionLogFieldsSchema.extend({
  id: uuidSchema,
  /** `null` for turns recorded before turns had an id. */
  turnId: uuidSchema.nullable(),
  /** `null` for turns recorded before endings were. */
  answerEnding: answerEndingSchema.nullable(),
  createdAt: isoDateTimeSchema,
})
export type InteractionLog = z.infer<typeof interactionLogSchema>

export const turnDiscardReasonSchema = z.enum(TURN_DISCARD_REASONS)
export type TurnDiscardReason = z.infer<typeof turnDiscardReasonSchema>

/**
 * A turn that cannot count as a measurement, kept apart from the valid ones so the study can report
 * how many were lost and why. Here `null` means "not measured".
 */
export const discardedTurnCreateSchema = z.object({
  /** See `interactionLogCreateSchema`. */
  turnId: uuidSchema,
  sessionId: uuidSchema,
  reason: turnDiscardReasonSchema,
  studentTranscript: z.string(),
  agentResponse: z.string().nullable(),
  sttLatencyMs: latencyMsSchema.nullable(),
  sttFirstPartialMs: latencyMsSchema.nullable().default(null),
  sttFinalizationMs: latencyMsSchema.nullable().default(null),
  ragLatencyMs: latencyMsSchema.nullable(),
  llmTtftMs: latencyMsSchema.nullable(),
  llmTotalLatencyMs: latencyMsSchema.nullable(),
  ttsLatencyMs: latencyMsSchema.nullable(),
})
export type DiscardedTurnCreate = z.infer<typeof discardedTurnCreateSchema>

export const discardedTurnSchema = discardedTurnCreateSchema.extend({
  id: uuidSchema,
  turnId: uuidSchema.nullable(),
  createdAt: isoDateTimeSchema,
})
export type DiscardedTurn = z.infer<typeof discardedTurnSchema>

export const LATENCY_METRICS = [
  'sttLatencyMs',
  'sttFirstPartialMs',
  'sttFinalizationMs',
  'ragLatencyMs',
  'llmTtftMs',
  'llmTotalLatencyMs',
  'ttsLatencyMs',
  'totalE2eLatencyMs',
] as const satisfies readonly (keyof TurnLatency)[]

export const latencyMetricSchema = z.enum(LATENCY_METRICS)
export type LatencyMetric = z.infer<typeof latencyMetricSchema>

const isLiveMetric = (metric: LatencyMetric) =>
  metric === 'sttFirstPartialMs' || metric === 'sttFinalizationMs'

/** What turns of one transcription mode measure. The two modes are never averaged together. */
export const latencyMetricsOf = (mode: SttMode): LatencyMetric[] =>
  LATENCY_METRICS.filter((metric) =>
    mode === 'streaming' ? metric !== 'sttLatencyMs' : !isLiveMetric(metric)
  )

export const metricSummarySchema = z.object({
  mean: z.number(),
  p50: z.number(),
  p95: z.number(),
  stdDev: z.number(),
})
export type MetricSummary = z.infer<typeof metricSummarySchema>

/** Aggregates for one cell of the ragEnabled × avatarEnabled design. */
export const conditionAnalyticsSchema = z.object({
  ragEnabled: z.boolean(),
  avatarEnabled: z.boolean(),
  sessionCount: z.number().int().nonnegative(),
  turnCount: z.number().int().nonnegative(),
  /** Turns lost to the statistics below; see `TURN_DISCARD_REASONS`. */
  discardedTurnCount: z.number().int().nonnegative(),
  /** `null` when the cell has no recorded turns yet. */
  latency: z.partialRecord(latencyMetricSchema, metricSummarySchema).nullable(),
  /** Turns behind `sttFirstPartialMs`, which not every turn has. */
  firstPartialCount: z.number().int().nonnegative(),
  /** Evaluations behind the questionnaire scores below, which are `null` without any. */
  evaluationCount: z.number().int().nonnegative(),
  susScore: metricSummarySchema.nullable(),
  tamPerceivedUsefulness: metricSummarySchema.nullable(),
  tamPerceivedEaseOfUse: metricSummarySchema.nullable(),
})
export type ConditionAnalytics = z.infer<typeof conditionAnalyticsSchema>

export const analyticsQuerySchema = z.object({
  sttMode: z.enum(STT_MODES).default('batch'),
  /** Only sessions of this version, whose own transcription mode replaces `sttMode`. */
  pipelineVersionId: uuidSchema.optional(),
})
export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>

export const analyticsResponseSchema = z.object({
  /** Only sessions of this transcription mode are counted. */
  sttMode: z.enum(STT_MODES),
  conditions: z.array(conditionAnalyticsSchema),
  generatedAt: isoDateTimeSchema,
})
export type AnalyticsResponse = z.infer<typeof analyticsResponseSchema>

/**
 * A version that sessions were created with. Versions of a pipeline are told apart, because each
 * may run other models.
 */
export const measuredPipelineSchema = z.object({
  versionId: uuidSchema,
  name: z.string().min(1),
  version: z.number().int().positive(),
  sttMode: z.enum(STT_MODES),
  sessionCount: z.number().int().positive(),
})
export type MeasuredPipeline = z.infer<typeof measuredPipelineSchema>
