import { isDeepStrictEqual } from 'node:util'
import { getDb, interactionLogs, type TutoringSessionRow, tutoringSessions } from '@monibot/db'
import {
  type CreateTutoringSession,
  type ListTutoringSessionsQuery,
  pipelineDifferences,
  pipelineMismatches,
  type RecordedInference,
  type ReportedInference,
  type SessionPipeline,
  type SessionTurnCount,
  type StudentSession,
  type TutoringSession,
} from '@monibot/types'
import { and, count, desc, eq, isNull, ne } from 'drizzle-orm'
import { env } from '../env'
import { HttpError, notFound } from '../lib/http-error'
import { neededFormerLlm } from '../lib/pipeline-catalog'
import { EMBEDDINGS, providerOfRevision } from './connections.service'

export const toTutoringSession = (row: TutoringSessionRow): TutoringSession => ({
  id: row.id,
  title: row.title,
  matrixRoomId: row.matrixRoomId,
  livekitRoomName: row.livekitRoomName,
  ragEnabled: row.ragEnabled,
  avatarEnabled: row.avatarEnabled,
  llmModel: row.llmModel,
  pipeline: row.pipeline,
  status: row.status,
  startedAt: row.startedAt?.toISOString() ?? null,
  endedAt: row.endedAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
  e2eeEnabled: row.callRoomEncrypted,
  callClient: row.callClient,
})

/**
 * Prefix of the LiveKit room a session gets at creation, until it adopts the call's own room
 * (`adoptCallRoom`).
 */
const PLACEHOLDER_ROOM_PREFIX = 'monibot-'

/** Whether the session already knows the LiveKit room its Element Call call runs in. */
export function hasAdoptedCallRoom(row: TutoringSessionRow): boolean {
  return row.callRoomAdopted
}

/** The session an earlier attempt with this id created, if it got that far. */
export async function findSessionByRequest(
  requestId: string
): Promise<TutoringSession | undefined> {
  const [row] = await getDb()
    .select()
    .from(tutoringSessions)
    .where(eq(tutoringSessions.creationRequestId, requestId))
  return row && toTutoringSession(row)
}

const llmModelOf = (config: SessionPipeline['config']) =>
  config.schemaVersion === 2 ? config.llm.model : config.llmModel

/** Stores a new session for an encrypted call room that already exists. */
export async function insertSession(
  { requestId, pipelineVersionId, llmModel, ...input }: CreateTutoringSession,
  matrixRoomId: string,
  pipeline: SessionPipeline | undefined
): Promise<TutoringSession> {
  const [row] = await getDb()
    .insert(tutoringSessions)
    .values({
      ...input,
      matrixRoomId,
      callRoomEncrypted: true,
      llmModel: (pipeline && llmModelOf(pipeline.config)) ?? llmModel ?? env.OLLAMA_LLM_MODEL,
      pipelineVersionId,
      pipeline,
      creationRequestId: requestId,
      livekitRoomName: `${PLACEHOLDER_ROOM_PREFIX}${crypto.randomUUID()}`,
      callClient: 'element_call',
    })
    .returning()
  if (!row) throw new Error('Insert into tutoring_sessions returned no row')
  return toTutoringSession(row)
}

export async function listSessions(query: ListTutoringSessionsQuery): Promise<TutoringSession[]> {
  const rows = await getDb()
    .select()
    .from(tutoringSessions)
    .where(query.status ? eq(tutoringSessions.status, query.status) : undefined)
    .orderBy(desc(tutoringSessions.createdAt))
  return rows.map(toTutoringSession)
}

const toStudentSession = ({
  id,
  title,
  status,
  callClient,
}: TutoringSessionRow): StudentSession => ({ id, title, status, callClient })

/**
 * Sessions a student can join: neither those from before the encrypted call rooms, nor those whose
 * LLM is gone.
 */
export async function listOpenSessions(): Promise<StudentSession[]> {
  const rows = await getDb()
    .select()
    .from(tutoringSessions)
    .where(and(ne(tutoringSessions.status, 'ended'), eq(tutoringSessions.callRoomEncrypted, true)))
    .orderBy(desc(tutoringSessions.createdAt))
  return rows.filter((row) => !neededFormerLlm(row)).map(toStudentSession)
}

export async function getStudentSession(id: string): Promise<StudentSession> {
  return toStudentSession(await getSessionRow(id))
}

/** Discarded turns are not counted: these are the ones the statistics use. */
export async function listTurnCounts(): Promise<SessionTurnCount[]> {
  return getDb()
    .select({ sessionId: interactionLogs.sessionId, turnCount: count() })
    .from(interactionLogs)
    .groupBy(interactionLogs.sessionId)
}

export async function getSessionRow(id: string): Promise<TutoringSessionRow> {
  const [row] = await getDb().select().from(tutoringSessions).where(eq(tutoringSessions.id, id))
  if (!row) throw notFound('Tutoring session')
  return row
}

/** Refuses a session nobody could answer any more, before MoniBot is called into it. */
export function assertLlmRemains(row: TutoringSessionRow) {
  if (!neededFormerLlm(row)) return
  throw new HttpError(409, 'SESSION_OUTDATED', 'The LLM of this session was in the environment')
}

/**
 * The session as the agent reads it before joining the call. Refused when its LLM is gone, or when
 * retrieval would use another embedding model than the pipeline's; the agent checks what it runs
 * itself.
 */
export async function getSessionForAgent(id: string): Promise<TutoringSession> {
  const row = await getSessionRow(id)
  assertLlmRemains(row)
  const session = toTutoringSession(row)
  const config = session.pipeline?.config
  if (config?.schemaVersion === 2) {
    assertNoneDiffer(pipelineDifferences(config.retrieval.embeddings, EMBEDDINGS))
  } else if (config) {
    assertNoneDiffer(pipelineMismatches(config, { embeddingModel: EMBEDDINGS.model }))
  }
  return session
}

function assertNoneDiffer(mismatches: string[]) {
  if (mismatches.length === 0) return
  throw new HttpError(409, 'PIPELINE_UNAVAILABLE', 'The pipeline of this session is not running', {
    mismatches,
  })
}

/** Adds the API's part to what the worker reported, and refuses what the session did not ask for. */
async function effectiveInference(
  pipeline: SessionPipeline | null,
  worker: ReportedInference
): Promise<RecordedInference> {
  const requested = pipeline?.config
  if (!('config' in worker)) {
    if (requested?.schemaVersion === 2) assertNoneDiffer(['schemaVersion'])
    const effective = { ...worker, embeddingModel: EMBEDDINGS.model }
    if (requested && requested.schemaVersion !== 2) {
      assertNoneDiffer(pipelineMismatches(requested, effective))
    }
    return effective
  }
  const { config } = worker
  const effective = {
    ...config,
    retrieval: { ...config.retrieval, embeddings: EMBEDDINGS },
  }
  assertNoneDiffer(pipelineDifferences(requested ?? {}, effective))
  return {
    ...worker,
    config: effective,
    llmProvider: await providerOfRevision(config.llm.connectionRevisionId),
  }
}

/**
 * Records what the agent answers this session with. It never changes afterwards: another worker
 * joining with other settings gets a conflict, since the session would mix two configurations.
 */
export async function recordInferenceConfig(
  id: string,
  worker: ReportedInference
): Promise<RecordedInference> {
  const inferenceConfig = await effectiveInference((await getSessionRow(id)).pipeline, worker)
  const [recorded] = await getDb()
    .update(tutoringSessions)
    .set({ inferenceConfig })
    .where(and(eq(tutoringSessions.id, id), isNull(tutoringSessions.inferenceConfig)))
    .returning({ id: tutoringSessions.id })
  if (recorded) return inferenceConfig

  const { inferenceConfig: existing } = await getSessionRow(id)
  if (!isDeepStrictEqual(existing, inferenceConfig)) {
    throw new HttpError(409, 'CONFLICT', 'The session was recorded with another configuration')
  }
  return inferenceConfig
}

/**
 * Makes the LiveKit room the call runs in (named by lk-jwt-service) the session's own. A session
 * that already has that room but is not marked is still marked.
 */
export async function adoptCallRoom(
  row: TutoringSessionRow,
  roomName: string
): Promise<TutoringSessionRow> {
  if (row.callRoomAdopted && row.livekitRoomName === roomName) return row
  const [updated] = await getDb()
    .update(tutoringSessions)
    .set({ livekitRoomName: roomName, callRoomAdopted: true })
    .where(eq(tutoringSessions.id, row.id))
    .returning()
  return updated ?? row
}

/** Moves a `scheduled` session to `active`; an already active session is left unchanged. */
export async function markSessionActive(
  row: TutoringSessionRow,
  startedAt = new Date()
): Promise<TutoringSessionRow> {
  if (row.status === 'ended') throw new HttpError(409, 'CONFLICT', 'Tutoring session has ended')
  if (row.status === 'active') return row
  const [updated] = await getDb()
    .update(tutoringSessions)
    .set({ status: 'active', startedAt })
    // The row may be stale: another student's arrival, or the end of the session, came first.
    .where(and(eq(tutoringSessions.id, row.id), eq(tutoringSessions.status, 'scheduled')))
    .returning()
  if (updated) return updated
  const current = await getSessionRow(row.id)
  if (current.status === 'ended') throw new HttpError(409, 'CONFLICT', 'Tutoring session has ended')
  return current
}

/** Ends the session, erasing the call password that one from before 2026-12-26 may still have. */
export async function markSessionEnded(row: TutoringSessionRow): Promise<TutoringSessionRow> {
  const [updated] = await getDb()
    .update(tutoringSessions)
    .set({ status: 'ended', endedAt: new Date(), e2eeKeyCiphertext: null })
    .where(eq(tutoringSessions.id, row.id))
    .returning()
  return updated ?? row
}
