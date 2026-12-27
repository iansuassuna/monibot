import {
  discardedTurns,
  getDb,
  interactionLogs,
  sessionParticipants,
  tutoringSessions,
  userEvaluations,
  users,
} from '@monibot/db'
import {
  type CreateUserEvaluation,
  evaluationSchemaFor,
  type InferenceConfig,
  inferenceConfigSchema,
  type Questionnaire,
  type UserEvaluation,
} from '@monibot/types'
import { asc, eq, sql } from 'drizzle-orm'
import { HttpError } from '../lib/http-error'
import { getSessionRow } from './sessions.service'
import { calculateSusScore, meanLikert } from './sus-scoring.service'

export async function getQuestionnaire(sessionId: string): Promise<Questionnaire> {
  const { avatarEnabled } = await getSessionRow(sessionId)
  return { avatarRated: avatarEnabled }
}

export async function createEvaluation(
  input: CreateUserEvaluation,
  userId: string
): Promise<UserEvaluation> {
  const db = getDb()
  const session = await getSessionRow(input.sessionId)
  const accepted = evaluationSchemaFor(session).safeParse(input)
  if (!accepted.success) {
    const { issues } = accepted.error
    throw new HttpError(
      422,
      'VALIDATION_ERROR',
      issues[0]?.message ?? 'Evaluation does not match the session',
      issues
    )
  }

  const [row] = await db
    .insert(userEvaluations)
    .values({
      sessionId: session.id,
      userId,
      susAnswers: input.susAnswers,
      susCalculatedScore: calculateSusScore(input.susAnswers),
      tamPerceivedUsefulnessAnswers: input.tamPerceivedUsefulnessAnswers,
      tamPerceivedEaseOfUseAnswers: input.tamPerceivedEaseOfUseAnswers,
      tamPerceivedUsefulness: meanLikert(input.tamPerceivedUsefulnessAnswers),
      tamPerceivedEaseOfUse: meanLikert(input.tamPerceivedEaseOfUseAnswers),
      avatarNaturalnessScore: input.avatarNaturalnessScore,
      comments: input.comments,
    })
    .onConflictDoNothing({ target: [userEvaluations.sessionId, userEvaluations.userId] })
    .returning()
  if (!row) throw new HttpError(409, 'CONFLICT', 'You have already evaluated this session')
  return { ...row, createdAt: row.createdAt.toISOString() }
}

/** The pipeline a session was created with; empty in those that chose none. */
const PIPELINE_SELECTION = {
  pipelineVersionId: tutoringSessions.pipelineVersionId,
  pipelineName: sql<string | null>`${tutoringSessions.pipeline}->>'name'`,
  pipelineVersion: sql<number | null>`(${tutoringSessions.pipeline}->>'version')::int`,
}
const PIPELINE_COLUMNS = ['pipelineName', 'pipelineVersion', 'pipelineVersionId'] as const

const INFERENCE_COLUMNS = inferenceConfigSchema.keyof().options

/** For sessions without a recorded configuration: the columns are there, empty. */
const UNKNOWN_INFERENCE: Record<keyof InferenceConfig, null> = {
  codeVersion: null,
  agentsVersion: null,
  promptVersion: null,
  llmProvider: null,
  temperature: null,
  reasoningEffort: null,
  preemptiveGeneration: null,
  sttModel: null,
  sttLanguage: null,
  ttsModel: null,
  retrievalTopK: null,
  retrievalMinScore: null,
  embeddingModel: null,
}

/** Every session without an id: Drizzle leaves out an undefined condition. */
const inSession = (sessionId: string | undefined) =>
  sessionId === undefined ? undefined : eq(tutoringSessions.id, sessionId)

/** One row per evaluation, with the session's experimental condition and each SUS and TAM item. */
export async function exportEvaluationRows(sessionId?: string) {
  const rows = await getDb()
    .select({
      evaluationId: userEvaluations.id,
      sessionId: tutoringSessions.id,
      sessionTitle: tutoringSessions.title,
      ragEnabled: tutoringSessions.ragEnabled,
      avatarEnabled: tutoringSessions.avatarEnabled,
      llmModel: tutoringSessions.llmModel,
      callClient: tutoringSessions.callClient,
      callRoomEncrypted: tutoringSessions.callRoomEncrypted,
      inferenceConfig: tutoringSessions.inferenceConfig,
      ...PIPELINE_SELECTION,
      userId: userEvaluations.userId,
      susAnswers: userEvaluations.susAnswers,
      susScore: userEvaluations.susCalculatedScore,
      tamUsefulnessAnswers: userEvaluations.tamPerceivedUsefulnessAnswers,
      tamEaseOfUseAnswers: userEvaluations.tamPerceivedEaseOfUseAnswers,
      tamPerceivedUsefulness: userEvaluations.tamPerceivedUsefulness,
      tamPerceivedEaseOfUse: userEvaluations.tamPerceivedEaseOfUse,
      avatarNaturalnessScore: userEvaluations.avatarNaturalnessScore,
      comments: userEvaluations.comments,
      createdAt: userEvaluations.createdAt,
    })
    .from(userEvaluations)
    .innerJoin(tutoringSessions, eq(userEvaluations.sessionId, tutoringSessions.id))
    .where(inSession(sessionId))
    .orderBy(asc(userEvaluations.createdAt))

  return rows.map(
    ({
      susAnswers,
      tamUsefulnessAnswers,
      tamEaseOfUseAnswers,
      inferenceConfig,
      createdAt,
      ...row
    }) => ({
      ...row,
      ...(inferenceConfig ?? UNKNOWN_INFERENCE),
      sus1: susAnswers[0] ?? null,
      sus2: susAnswers[1] ?? null,
      sus3: susAnswers[2] ?? null,
      sus4: susAnswers[3] ?? null,
      sus5: susAnswers[4] ?? null,
      sus6: susAnswers[5] ?? null,
      sus7: susAnswers[6] ?? null,
      sus8: susAnswers[7] ?? null,
      sus9: susAnswers[8] ?? null,
      sus10: susAnswers[9] ?? null,
      tamUsefulness1: tamUsefulnessAnswers?.[0] ?? null,
      tamUsefulness2: tamUsefulnessAnswers?.[1] ?? null,
      tamUsefulness3: tamUsefulnessAnswers?.[2] ?? null,
      tamUsefulness4: tamUsefulnessAnswers?.[3] ?? null,
      tamEaseOfUse1: tamEaseOfUseAnswers?.[0] ?? null,
      tamEaseOfUse2: tamEaseOfUseAnswers?.[1] ?? null,
      tamEaseOfUse3: tamEaseOfUseAnswers?.[2] ?? null,
      tamEaseOfUse4: tamEaseOfUseAnswers?.[3] ?? null,
      createdAt: createdAt.toISOString(),
    })
  )
}

export const EVALUATION_EXPORT_COLUMNS = [
  'evaluationId',
  'sessionId',
  'sessionTitle',
  'ragEnabled',
  'avatarEnabled',
  'llmModel',
  ...PIPELINE_COLUMNS,
  'callClient',
  'callRoomEncrypted',
  'userId',
  'sus1',
  'sus2',
  'sus3',
  'sus4',
  'sus5',
  'sus6',
  'sus7',
  'sus8',
  'sus9',
  'sus10',
  'susScore',
  'tamUsefulness1',
  'tamUsefulness2',
  'tamUsefulness3',
  'tamUsefulness4',
  'tamEaseOfUse1',
  'tamEaseOfUse2',
  'tamEaseOfUse3',
  'tamEaseOfUse4',
  'tamPerceivedUsefulness',
  'tamPerceivedEaseOfUse',
  'avatarNaturalnessScore',
  'comments',
  ...INFERENCE_COLUMNS,
  'createdAt',
] as const

/** One row per voice turn, with the session's experimental condition and all latencies. */
export async function exportInteractionRows(sessionId?: string) {
  const rows = await getDb()
    .select({
      interactionId: interactionLogs.id,
      turnId: interactionLogs.turnId,
      sessionId: tutoringSessions.id,
      ragEnabled: tutoringSessions.ragEnabled,
      avatarEnabled: tutoringSessions.avatarEnabled,
      llmModel: tutoringSessions.llmModel,
      callClient: tutoringSessions.callClient,
      callRoomEncrypted: tutoringSessions.callRoomEncrypted,
      inferenceConfig: tutoringSessions.inferenceConfig,
      ...PIPELINE_SELECTION,
      studentTranscript: interactionLogs.studentTranscript,
      agentResponse: interactionLogs.agentResponse,
      answerEnding: interactionLogs.answerEnding,
      retrievedChunks: interactionLogs.retrievedChunks,
      sttLatencyMs: interactionLogs.sttLatencyMs,
      ragLatencyMs: interactionLogs.ragLatencyMs,
      llmTtftMs: interactionLogs.llmTtftMs,
      llmTotalLatencyMs: interactionLogs.llmTotalLatencyMs,
      ttsLatencyMs: interactionLogs.ttsLatencyMs,
      totalE2eLatencyMs: interactionLogs.totalE2eLatencyMs,
      createdAt: interactionLogs.createdAt,
    })
    .from(interactionLogs)
    .innerJoin(tutoringSessions, eq(interactionLogs.sessionId, tutoringSessions.id))
    .where(inSession(sessionId))
    .orderBy(asc(interactionLogs.createdAt))

  return rows.map(({ retrievedChunks, inferenceConfig, createdAt, ...row }) => ({
    ...row,
    ...(inferenceConfig ?? UNKNOWN_INFERENCE),
    retrievedChunkCount: retrievedChunks.length,
    topChunkScore: retrievedChunks[0]?.score ?? null,
    createdAt: createdAt.toISOString(),
  }))
}

export const INTERACTION_EXPORT_COLUMNS = [
  'interactionId',
  'turnId',
  'sessionId',
  'ragEnabled',
  'avatarEnabled',
  'llmModel',
  ...PIPELINE_COLUMNS,
  'callClient',
  'callRoomEncrypted',
  'studentTranscript',
  'agentResponse',
  'answerEnding',
  'retrievedChunkCount',
  'topChunkScore',
  'sttLatencyMs',
  'ragLatencyMs',
  'llmTtftMs',
  'llmTotalLatencyMs',
  'ttsLatencyMs',
  'totalE2eLatencyMs',
  ...INFERENCE_COLUMNS,
  'createdAt',
] as const

/** One row per turn that could not be measured, with the reason. Empty latency: not measured. */
export async function exportDiscardedTurnRows(sessionId?: string) {
  const rows = await getDb()
    .select({
      discardedTurnId: discardedTurns.id,
      turnId: discardedTurns.turnId,
      sessionId: tutoringSessions.id,
      ragEnabled: tutoringSessions.ragEnabled,
      avatarEnabled: tutoringSessions.avatarEnabled,
      llmModel: tutoringSessions.llmModel,
      callClient: tutoringSessions.callClient,
      callRoomEncrypted: tutoringSessions.callRoomEncrypted,
      inferenceConfig: tutoringSessions.inferenceConfig,
      ...PIPELINE_SELECTION,
      reason: discardedTurns.reason,
      studentTranscript: discardedTurns.studentTranscript,
      agentResponse: discardedTurns.agentResponse,
      sttLatencyMs: discardedTurns.sttLatencyMs,
      ragLatencyMs: discardedTurns.ragLatencyMs,
      llmTtftMs: discardedTurns.llmTtftMs,
      llmTotalLatencyMs: discardedTurns.llmTotalLatencyMs,
      ttsLatencyMs: discardedTurns.ttsLatencyMs,
      createdAt: discardedTurns.createdAt,
    })
    .from(discardedTurns)
    .innerJoin(tutoringSessions, eq(discardedTurns.sessionId, tutoringSessions.id))
    .where(inSession(sessionId))
    .orderBy(asc(discardedTurns.createdAt))

  return rows.map(({ inferenceConfig, createdAt, ...row }) => ({
    ...row,
    ...(inferenceConfig ?? UNKNOWN_INFERENCE),
    createdAt: createdAt.toISOString(),
  }))
}

export const DISCARDED_TURN_EXPORT_COLUMNS = [
  'discardedTurnId',
  'turnId',
  'sessionId',
  'ragEnabled',
  'avatarEnabled',
  'llmModel',
  ...PIPELINE_COLUMNS,
  'callClient',
  'callRoomEncrypted',
  'reason',
  'studentTranscript',
  'agentResponse',
  'sttLatencyMs',
  'ragLatencyMs',
  'llmTtftMs',
  'llmTotalLatencyMs',
  'ttsLatencyMs',
  ...INFERENCE_COLUMNS,
  'createdAt',
] as const

/**
 * One row per person who joined a session's call. The account id is the same as in the evaluations
 * export; the name stays out. The role tells a researcher's test from a student.
 */
export async function exportParticipantRows(sessionId?: string) {
  const rows = await getDb()
    .select({
      participantId: sessionParticipants.id,
      sessionId: tutoringSessions.id,
      sessionTitle: tutoringSessions.title,
      ragEnabled: tutoringSessions.ragEnabled,
      avatarEnabled: tutoringSessions.avatarEnabled,
      llmModel: tutoringSessions.llmModel,
      callClient: tutoringSessions.callClient,
      callRoomEncrypted: tutoringSessions.callRoomEncrypted,
      inferenceConfig: tutoringSessions.inferenceConfig,
      ...PIPELINE_SELECTION,
      userId: sessionParticipants.userId,
      userRole: users.role,
      joinedAt: sessionParticipants.joinedAt,
    })
    .from(sessionParticipants)
    .innerJoin(tutoringSessions, eq(sessionParticipants.sessionId, tutoringSessions.id))
    .leftJoin(users, eq(sessionParticipants.userId, users.id))
    .where(inSession(sessionId))
    .orderBy(asc(sessionParticipants.joinedAt))

  return rows.map(({ inferenceConfig, joinedAt, ...row }) => ({
    ...row,
    ...(inferenceConfig ?? UNKNOWN_INFERENCE),
    joinedAt: joinedAt.toISOString(),
  }))
}

export const PARTICIPANT_EXPORT_COLUMNS = [
  'participantId',
  'sessionId',
  'sessionTitle',
  'ragEnabled',
  'avatarEnabled',
  'llmModel',
  ...PIPELINE_COLUMNS,
  'callClient',
  'callRoomEncrypted',
  'userId',
  'userRole',
  ...INFERENCE_COLUMNS,
  'joinedAt',
] as const
