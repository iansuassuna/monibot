import {
  ANSWER_ENDINGS,
  CALL_CLIENTS,
  DEFAULT_LLM_MODEL,
  type RecordedInference,
  type RetrievedChunkRef,
  type SessionPipeline,
  TURN_DISCARD_REASONS,
  TUTORING_SESSION_STATUSES,
} from '@monibot/types'
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'
import { users } from './auth'
import { pipelineVersions } from './pipelines'

export const tutoringSessionStatusEnum = pgEnum(
  'tutoring_session_status',
  TUTORING_SESSION_STATUSES
)

export const callClientEnum = pgEnum('call_client', CALL_CLIENTS)

export const answerEndingEnum = pgEnum('answer_ending', ANSWER_ENDINGS)

export const turnDiscardReasonEnum = pgEnum('turn_discard_reason', TURN_DISCARD_REASONS)

export const tutoringSessions = pgTable(
  'tutoring_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    /** Null only for sessions from before every session had a Matrix call room. */
    matrixRoomId: text('matrix_room_id'),
    // Not unique: lk-jwt-service derives the LiveKit room from the Matrix room alone, so successive
    // sessions in one Matrix room share it. Dispatch metadata carries the session id instead.
    livekitRoomName: text('livekit_room_name').notNull(),
    /** Whether `livekitRoomName` is the room the call runs in, not the one minted at creation. */
    callRoomAdopted: boolean('call_room_adopted').notNull().default(false),
    /**
     * Whether the Matrix call room is encrypted, so each participant has their own media key.
     * Fixed at creation; false only in sessions from before 2026-12-26, which shared one password.
     */
    callRoomEncrypted: boolean('call_room_encrypted').notNull().default(false),
    ragEnabled: boolean('rag_enabled').notNull().default(true),
    avatarEnabled: boolean('avatar_enabled').notNull().default(true),
    llmModel: text('llm_model').notNull().default(DEFAULT_LLM_MODEL),
    /** Null, with `pipeline`, in sessions created without choosing a version. */
    pipelineVersionId: uuid('pipeline_version_id').references(() => pipelineVersions.id),
    /**
     * What the session was asked to run with, copied at creation and fixed from then on. What did
     * run is `inferenceConfig`, reported by the agent.
     */
    pipeline: jsonb('pipeline').$type<SessionPipeline>(),
    /** See `requestId` in `createTutoringSessionSchema`. */
    creationRequestId: uuid('creation_request_id').unique(
      'tutoring_sessions_creation_request_unique'
    ),
    /**
     * No longer written. The sealed call password of sessions from before 2026-12-26 that were never
     * ended; ending one clears it.
     */
    e2eeKeyCiphertext: text('e2ee_key_ciphertext'),
    /** Methodology flag: `element_call` for every new session (see `CALL_CLIENTS`). */
    callClient: callClientEnum('call_client').notNull().default('livekit_web'),
    /**
     * What the agent answered with, reported when it joins and fixed from then on. Null while no
     * agent has joined, and in sessions from before it was recorded.
     */
    inferenceConfig: jsonb('inference_config').$type<RecordedInference>(),
    status: tutoringSessionStatusEnum('status').notNull().default('scheduled'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('tutoring_sessions_matrix_room_id_idx').on(table.matrixRoomId),
    index('tutoring_sessions_condition_idx').on(table.ragEnabled, table.avatarEnabled),
  ]
)

/** Who joined each session's call, and when. Opening the session page is not joining. */
export const sessionParticipants = pgTable(
  'session_participants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => tutoringSessions.id, { onDelete: 'cascade' }),
    /** Null once the account is deleted: someone still took part. */
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    /** First time only; joining again does not change it. */
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique('session_participants_session_user_unique').on(table.sessionId, table.userId),
    index('session_participants_user_id_idx').on(table.userId),
  ]
)

export const interactionLogs = pgTable(
  'interaction_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => tutoringSessions.id, { onDelete: 'cascade' }),
    /** Chosen by the worker, so a resent turn is recorded once. Null only for older turns. */
    turnId: uuid('turn_id'),
    studentTranscript: text('student_transcript').notNull(),
    retrievedChunks: jsonb('retrieved_chunks').$type<RetrievedChunkRef[]>().notNull().default([]),
    agentResponse: text('agent_response').notNull(),
    /** Null only for turns recorded before endings were: how they ended is unknown. */
    answerEnding: answerEndingEnum('answer_ending'),
    /** Null only with live transcription, which has the two measurements below instead. */
    sttLatencyMs: integer('stt_latency_ms'),
    /** Null without live transcription, or when the first words came with the final text. */
    sttFirstPartialMs: integer('stt_first_partial_ms'),
    /** Null without live transcription. */
    sttFinalizationMs: integer('stt_finalization_ms'),
    ragLatencyMs: integer('rag_latency_ms').notNull(),
    llmTtftMs: integer('llm_ttft_ms').notNull(),
    llmTotalLatencyMs: integer('llm_total_latency_ms').notNull(),
    ttsLatencyMs: integer('tts_latency_ms').notNull(),
    totalE2eLatencyMs: integer('total_e2e_latency_ms').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('interaction_logs_session_id_idx').on(table.sessionId, table.createdAt),
    unique('interaction_logs_session_turn_unique').on(table.sessionId, table.turnId),
    check(
      'interaction_logs_stt_measured',
      sql`num_nonnulls(${table.sttLatencyMs}, ${table.sttFinalizationMs}) = 1`
    ),
  ]
)

/**
 * Voice turns that could not be measured, with the reason. Apart from `interaction_logs`, where a
 * null latency does not exist in that session's mode: here `null` means "not measured".
 */
export const discardedTurns = pgTable(
  'discarded_turns',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => tutoringSessions.id, { onDelete: 'cascade' }),
    /** See `interaction_logs.turn_id`. */
    turnId: uuid('turn_id'),
    reason: turnDiscardReasonEnum('reason').notNull(),
    studentTranscript: text('student_transcript').notNull(),
    agentResponse: text('agent_response'),
    sttLatencyMs: integer('stt_latency_ms'),
    sttFirstPartialMs: integer('stt_first_partial_ms'),
    sttFinalizationMs: integer('stt_finalization_ms'),
    ragLatencyMs: integer('rag_latency_ms'),
    llmTtftMs: integer('llm_ttft_ms'),
    llmTotalLatencyMs: integer('llm_total_latency_ms'),
    ttsLatencyMs: integer('tts_latency_ms'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('discarded_turns_session_id_idx').on(table.sessionId, table.createdAt),
    unique('discarded_turns_session_turn_unique').on(table.sessionId, table.turnId),
  ]
)

export type TutoringSessionRow = typeof tutoringSessions.$inferSelect
export type NewTutoringSessionRow = typeof tutoringSessions.$inferInsert
export type SessionParticipantRow = typeof sessionParticipants.$inferSelect
export type InteractionLogRow = typeof interactionLogs.$inferSelect
export type NewInteractionLogRow = typeof interactionLogs.$inferInsert
export type DiscardedTurnRow = typeof discardedTurns.$inferSelect
