import {
  type AgentCallCredentials,
  type AgentE2eeKey,
  type AgentEventDelivery,
  type AgentPresenceResult,
  type AgentPresenceState,
  type AgentStateEvent,
  agentCallCredentialsSchema,
  agentE2eeKeySchema,
  agentEventDeliverySchema,
  agentPresenceResultSchema,
  type DiscardedTurnCreate,
  discardedTurnSchema,
  type InteractionLogCreate,
  inferenceConfigSchema,
  interactionLogSchema,
  type RetrieveRequest,
  type RetrieveResponse,
  retrieveResponseSchema,
  type StudentArrival,
  type StudentArrivalResult,
  studentArrivalResultSchema,
  type TutoringSession,
  tutoringSessionSchema,
  type WorkerInferenceConfig,
} from '@monibot/types'
import { z } from 'zod'
import { env } from './env'
import { TelemetryRejectedError } from './telemetry-reporter'

class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
    this.name = 'ApiRequestError'
  }
}

const REQUEST_TIMEOUT_MS = 10_000
const successEnvelopeSchema = z.object({ success: z.literal(true), data: z.unknown() })

async function request<Schema extends z.ZodType>(
  path: string,
  init: { method: 'GET' | 'POST'; body?: unknown },
  schema: Schema
): Promise<z.output<Schema>> {
  const response = await fetch(new URL(path, env.API_INTERNAL_URL), {
    method: init.method,
    headers: { 'content-type': 'application/json', 'x-agent-secret': env.AGENT_SECRET },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
  const body: unknown = await response.json().catch(() => undefined)
  if (!response.ok) {
    throw new ApiRequestError(
      response.status,
      `API ${init.method} ${path} failed with ${response.status}: ${JSON.stringify(body)}`
    )
  }
  const envelope = successEnvelopeSchema.parse(body)
  return schema.parse(envelope.data)
}

export function fetchSession(sessionId: string): Promise<TutoringSession> {
  return request(`/api/sessions/${sessionId}`, { method: 'GET' }, tutoringSessionSchema)
}

/** The session's Element Call E2EE key (agent-only endpoint); null for an unencrypted call. */
export function fetchE2eeKey(sessionId: string): Promise<AgentE2eeKey> {
  return request(`/api/sessions/${sessionId}/e2ee-key`, { method: 'GET' }, agentE2eeKeySchema)
}

/** MoniBot's Matrix login for an encrypted call, on a device of its own each time (agent-only). */
export function fetchCallCredentials(sessionId: string): Promise<AgentCallCredentials> {
  return request(
    `/api/sessions/${sessionId}/agent-call`,
    { method: 'POST' },
    agentCallCredentialsSchema
  )
}

/** Tells the API the agent joined, is still in, or left the room (Matrix call membership). */
export function reportAgentPresence(
  sessionId: string,
  state: AgentPresenceState
): Promise<AgentPresenceResult> {
  return request(
    `/api/sessions/${sessionId}/agent-presence`,
    { method: 'POST', body: { state } },
    agentPresenceResultSchema
  )
}

/** Relays one live agent event to the pages watching the session (SSE). */
export function sendAgentEvent(
  sessionId: string,
  event: AgentStateEvent
): Promise<AgentEventDelivery> {
  return request(
    `/api/sessions/${sessionId}/agent-events`,
    { method: 'POST', body: event },
    agentEventDeliverySchema
  )
}

export function retrieveChunks(input: RetrieveRequest): Promise<RetrieveResponse> {
  return request('/api/knowledge/retrieve', { method: 'POST', body: input }, retrieveResponseSchema)
}

/** Timeouts and rate limits can succeed on retry with the same payload. */
async function upload<Schema extends z.ZodType>(
  path: string,
  body: unknown,
  schema: Schema
): Promise<z.output<Schema>> {
  try {
    return await request(path, { method: 'POST', body }, schema)
  } catch (error) {
    if (
      error instanceof ApiRequestError &&
      error.status >= 400 &&
      error.status < 500 &&
      error.status !== 408 &&
      error.status !== 429
    ) {
      throw new TelemetryRejectedError(error.status, error.message)
    }
    throw error
  }
}

/** Records a student's entry in an encrypted call, which the API cannot read by itself. */
export const sendStudentArrival = (
  sessionId: string,
  arrival: StudentArrival
): Promise<StudentArrivalResult> =>
  upload(`/api/sessions/${sessionId}/student-arrival`, arrival, studentArrivalResultSchema)

/** Records what the session is answered with; rejected if it was recorded with something else. */
export const sendInferenceConfig = (sessionId: string, config: WorkerInferenceConfig) =>
  upload(`/api/sessions/${sessionId}/inference-config`, config, inferenceConfigSchema)

export const sendInteractionLog = (log: InteractionLogCreate) =>
  upload('/api/telemetry/logs', log, interactionLogSchema)

export const sendDiscardedTurn = (turn: DiscardedTurnCreate) =>
  upload('/api/telemetry/discarded-turns', turn, discardedTurnSchema)
