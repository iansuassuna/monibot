import { z } from 'zod'
import { isoDateTimeSchema, uuidSchema } from './common'
import { AGENT_PRESENCE_STATES, CALL_CLIENTS, TUTORING_SESSION_STATUSES } from './constants'
import { sessionPipelineSchema } from './session-pipeline'

export const tutoringSessionStatusSchema = z.enum(TUTORING_SESSION_STATUSES)

export const callClientSchema = z.enum(CALL_CLIENTS)
export type CallClient = z.infer<typeof callClientSchema>
export type TutoringSessionStatus = z.infer<typeof tutoringSessionStatusSchema>

/** Independent variables of the experiment; fixed for the lifetime of a session. */
export const experimentalConditionSchema = z.object({
  ragEnabled: z.boolean().default(true),
  avatarEnabled: z.boolean().default(true),
})
export type ExperimentalCondition = z.infer<typeof experimentalConditionSchema>

export const createTutoringSessionSchema = experimentalConditionSchema
  .extend({
    title: z.string().trim().min(1).max(200),
    /** A version from `GET /pipelines`. Without one, the session records no pipeline. */
    pipelineVersionId: uuidSchema.optional(),
    /**
     * Chosen by the client for one attempt to create a session. Sending the attempt again returns the
     * session it created, instead of a second one with another call room.
     */
    requestId: uuidSchema.optional(),
    /** Omitted → the API uses its configured default (`LLM_MODEL`, else `OLLAMA_LLM_MODEL`), so the default follows the hardware. */
    llmModel: z.string().trim().min(1).optional(),
  })
  .refine((input) => !(input.pipelineVersionId && input.llmModel), {
    path: ['llmModel'],
    message: 'A pipeline version already sets the model: send one or the other',
  })
export type CreateTutoringSession = z.infer<typeof createTutoringSessionSchema>

export const tutoringSessionSchema = z.object({
  id: uuidSchema,
  title: z.string(),
  /** Null only for sessions from before every session had a Matrix call room. */
  matrixRoomId: z.string().nullable(),
  livekitRoomName: z.string(),
  ragEnabled: z.boolean(),
  avatarEnabled: z.boolean(),
  llmModel: z.string(),
  /** Null in sessions created without choosing a version, such as all from before 2026-12-27. */
  pipeline: sessionPipelineSchema.nullable().default(null),
  status: tutoringSessionStatusSchema,
  startedAt: isoDateTimeSchema.nullable(),
  endedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  /** Whether the call room is encrypted, each participant with their own media key. */
  e2eeEnabled: z.boolean(),
  /** Client the call ran on; fixed at creation (see `CALL_CLIENTS`). */
  callClient: callClientSchema,
})
export type TutoringSession = z.infer<typeof tutoringSessionSchema>

/**
 * What a student's page knows about a session. Never the experimental condition: sessions are open
 * to every student, who could otherwise choose one by it.
 */
export const studentSessionSchema = tutoringSessionSchema.pick({
  id: true,
  title: true,
  status: true,
  callClient: true,
})
export type StudentSession = z.infer<typeof studentSessionSchema>

/** Researchers only: someone who joined a session's call. */
export const sessionParticipantSchema = z.object({
  sessionId: uuidSchema,
  /** Null, like `name`, once the account is deleted. */
  userId: z.string().nullable(),
  name: z.string().nullable(),
  /** When they first joined; joining again does not change it. */
  joinedAt: isoDateTimeSchema,
})
export type SessionParticipant = z.infer<typeof sessionParticipantSchema>

/** Researchers only: the valid turns of a session. Sessions without any are left out. */
export const sessionTurnCountSchema = z.object({
  sessionId: uuidSchema,
  turnCount: z.number().int().positive(),
})
export type SessionTurnCount = z.infer<typeof sessionTurnCountSchema>

export const listTutoringSessionsQuerySchema = z.object({
  status: tutoringSessionStatusSchema.optional(),
})
export type ListTutoringSessionsQuery = z.infer<typeof listTutoringSessionsQuerySchema>

const matrixUserIdSchema = z.string().regex(/^@[^:]+:.+$/)

/** `m.livekit` is the stable name (MSC4195); Element Call still writes `livekit` in state events. */
export const LIVEKIT_FOCUS_TYPES = ['livekit', 'm.livekit'] as const

/**
 * LiveKit focus advertised in a MatrixRTC membership (MSC4195): `url` is the SFU's address, for
 * which members ask their homeserver for a token.
 */
export const livekitFocusSchema = z.looseObject({
  type: z.enum(LIVEKIT_FOCUS_TYPES),
  url: z.string().min(1),
})
export type LivekitFocus = z.infer<typeof livekitFocusSchema>

/** One entry of `GET /_matrix/client/v3/rooms/{roomId}/state` (Matrix client-server API). */
export const matrixStateEventSchema = z.looseObject({
  type: z.string(),
  sender: z.string(),
  state_key: z.string(),
  content: z.record(z.string(), z.unknown()),
})
export type MatrixStateEvent = z.infer<typeof matrixStateEventSchema>

/**
 * Metadata the API attaches to a LiveKit agent dispatch; the worker parses it on job start. Element
 * Call shows a participant only if its LiveKit identity matches a MatrixRTC membership.
 */
export const agentDispatchMetadataSchema = z.object({
  sessionId: uuidSchema,
  /**
   * MoniBot's Matrix account in the call room. The worker publishes its own membership and joins
   * with the identity derived from this account and a `member.id` new to each job.
   */
  callAccountUserId: matrixUserIdSchema,
  /**
   * Lets the worker ask for the credentials of this session's connections, for a few minutes and
   * together with the agent secret. Absent when the API has no connections of its own.
   */
  grant: z.string().max(200).optional(),
})
export type AgentDispatchMetadata = z.infer<typeof agentDispatchMetadataSchema>

export const agentPresenceStateSchema = z.enum(AGENT_PRESENCE_STATES)
export type AgentPresenceState = z.infer<typeof agentPresenceStateSchema>

/** Worker → API: the agent joined, is still in, or left the session's LiveKit room. */
export const agentPresenceSchema = z.object({ state: agentPresenceStateSchema })
export type AgentPresence = z.infer<typeof agentPresenceSchema>

/** Whether MoniBot counts as being in the call after the report. */
export const agentPresenceResultSchema = z.object({ present: z.boolean() })
export type AgentPresenceResult = z.infer<typeof agentPresenceResultSchema>

/**
 * Answer to `POST /sessions/:id/call`, what a student's page needs to join the call through embedded
 * Element Call: a Matrix login on a new device, revoked when the session ends. There is no call
 * password: each participant makes their own media key.
 * Secret: never cached, never logged.
 */
export const studentCallCredentialsSchema = z.object({
  homeserverUrl: z.url(),
  elementCallUrl: z.url(),
  userId: matrixUserIdSchema,
  deviceId: z.string().min(1),
  accessToken: z.string().min(1),
  roomId: z.string().min(1),
})
export type StudentCallCredentials = z.infer<typeof studentCallCredentialsSchema>

/**
 * Agent-only, `POST /sessions/:id/agent-call`: a Matrix login of MoniBot's call account on a new
 * device, for a session whose call room is encrypted. It replaces the session's earlier login and is
 * revoked when the session ends. `homeserverUrl` is the address servers use, not browsers.
 * Secret: never cached, never logged.
 */
export const agentCallCredentialsSchema = studentCallCredentialsSchema
  .pick({
    homeserverUrl: true,
    userId: true,
    deviceId: true,
    accessToken: true,
    roomId: true,
  })
  .extend({
    /** Where MoniBot publishes its media, for the membership it announces. */
    transport: livekitFocusSchema,
  })
export type AgentCallCredentials = z.infer<typeof agentCallCredentialsSchema>

/**
 * Worker → API, `POST /sessions/:id/student-arrival`: a student entered the call. In an encrypted
 * room only the worker can read the presence that says so. Reporting the same arrival again is
 * harmless, so the worker may retry.
 */
export const studentArrivalSchema = z.object({
  /** The student's Matrix account, the presence event's `sender`. */
  matrixUserId: matrixUserIdSchema,
  /** The presence event's own time (`origin_server_ts`), not when the worker read it. */
  joinedAt: isoDateTimeSchema,
})
export type StudentArrival = z.infer<typeof studentArrivalSchema>

/** `recorded` is false when the Matrix account belongs to no web account. */
export const studentArrivalResultSchema = z.object({ recorded: z.boolean() })
export type StudentArrivalResult = z.infer<typeof studentArrivalResultSchema>

/** `already_in_call`: no `agent-presence` event will follow, so the page must not wait for one. */
export const AGENT_CALL_OUTCOMES = ['called', 'already_in_call'] as const

/**
 * Answer to `POST /sessions/:id/call/agent`, the page calling MoniBot again in a call it has left.
 * The request has no body.
 */
export const agentCallResultSchema = z.object({ outcome: z.enum(AGENT_CALL_OUTCOMES) })
export type AgentCallResult = z.infer<typeof agentCallResultSchema>
