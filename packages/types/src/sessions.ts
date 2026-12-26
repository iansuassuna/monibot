import { z } from 'zod'
import { isoDateTimeSchema, uuidSchema } from './common'
import {
  AGENT_MATRIX_MEMBERSHIP_OUTCOMES,
  AGENT_PRESENCE_STATES,
  CALL_CLIENTS,
  TUTORING_SESSION_STATUSES,
} from './constants'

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

export const createTutoringSessionSchema = experimentalConditionSchema.extend({
  title: z.string().trim().min(1).max(200),
  /** Omitted → the API uses its configured default (`LLM_MODEL`, else `OLLAMA_LLM_MODEL`), so the default follows the hardware. */
  llmModel: z.string().trim().min(1).optional(),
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
  status: tutoringSessionStatusSchema,
  startedAt: isoDateTimeSchema.nullable(),
  endedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  /** Whether the session still holds its call key: until it ends (the key is never exposed). */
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

/** Agent-only: the session's Element Call E2EE key, or null once the session has ended. */
export const agentE2eeKeySchema = z.object({ sharedKey: z.string().min(1).nullable() })
export type AgentE2eeKey = z.infer<typeof agentE2eeKeySchema>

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
 * MSC4143 `m.call.member` state event as forwarded by the homeserver webhook.
 * Empty `content` means the member left the call.
 */
export const matrixCallMemberEventSchema = z.object({
  type: z.enum(['m.call.member', 'org.matrix.msc3401.call.member']),
  /** Always set by the homeserver in appservice transactions; absent in hand-made webhook calls. */
  event_id: z.string().optional(),
  room_id: z.string(),
  sender: z.string(),
  state_key: z.string(),
  origin_server_ts: z.number().int(),
  content: z.looseObject({
    application: z.string().optional(),
    call_id: z.string().optional(),
    device_id: z.string().optional(),
    /** Id of this membership; the member's LiveKit identity is a hash of it. */
    membershipID: z.string().optional(),
    focus_active: z.looseObject({ type: z.string() }).optional(),
    foci_preferred: z
      .array(z.union([livekitFocusSchema, z.looseObject({ type: z.string() })]))
      .optional(),
  }),
})
export type MatrixCallMemberEvent = z.infer<typeof matrixCallMemberEventSchema>

/**
 * MSC4143 `m.rtc.member` event of a member in `matrix_2_0`: a sticky message event (MSC4354), so it
 * has no `state_key`. Each join has its own `member.id`, and only a leave naming that id ends it:
 * one user can hold several memberships at once.
 */
export const matrixRtcMemberEventSchema = z.object({
  type: z.literal('m.rtc.member'),
  event_id: z.string().optional(),
  room_id: z.string(),
  sender: z.string(),
  origin_server_ts: z.number().int(),
  content: z.union([
    z.looseObject({
      member: z.looseObject({ id: z.string().min(1), membership: z.literal('join') }),
      application: z.looseObject({ type: z.string() }),
      transports: z.looseObject({
        published: z.array(z.union([livekitFocusSchema, z.looseObject({ type: z.string() })])),
      }),
    }),
    z.looseObject({
      member: z.looseObject({ id: z.string().min(1), membership: z.literal('leave') }),
    }),
  ]),
})
export type MatrixRtcMemberEvent = z.infer<typeof matrixRtcMemberEventSchema>

/** Call membership in either format: Element Call's `compatibility` or `matrix_2_0`. */
export const matrixMembershipEventSchema = z.discriminatedUnion('type', [
  matrixCallMemberEventSchema,
  matrixRtcMemberEventSchema,
])
export type MatrixMembershipEvent = z.infer<typeof matrixMembershipEventSchema>

/** `membership_ended`: one of the sender's memberships is over; they may still hold another. */
export const MATRIX_WEBHOOK_ACTIONS = [
  'dispatched',
  'member_left',
  'membership_ended',
  'ignored',
] as const

export const matrixWebhookResultSchema = z.object({
  action: z.enum(MATRIX_WEBHOOK_ACTIONS),
  sessionId: uuidSchema.nullable(),
  reason: z.string().optional(),
})
export type MatrixWebhookResult = z.infer<typeof matrixWebhookResultSchema>

/**
 * Metadata the API attaches to a LiveKit agent dispatch; the worker parses it on job start. Element
 * Call shows a participant only if its LiveKit identity matches a MatrixRTC membership, so exactly
 * one of the two fields below says how the agent gets its identity, and which kind of call it is.
 */
export const agentDispatchMetadataSchema = z
  .object({
    sessionId: uuidSchema,
    /** Shared password: the identity to join with, of the membership the API publishes. */
    participantIdentity: z.string().min(1).optional(),
    /**
     * Encrypted call room: MoniBot's Matrix account in it. The worker publishes its own membership
     * and joins with the identity derived from this account and a `member.id` new to each job.
     */
    callAccountUserId: matrixUserIdSchema.optional(),
  })
  .refine(
    ({ participantIdentity, callAccountUserId }) =>
      (participantIdentity === undefined) !== (callAccountUserId === undefined),
    'Exactly one of participantIdentity and callAccountUserId is required'
  )
export type AgentDispatchMetadata = z.infer<typeof agentDispatchMetadataSchema>

export const agentPresenceStateSchema = z.enum(AGENT_PRESENCE_STATES)
export type AgentPresenceState = z.infer<typeof agentPresenceStateSchema>

/** Worker → API: the agent joined, is still in, or left the session's LiveKit room. */
export const agentPresenceSchema = z.object({ state: agentPresenceStateSchema })
export type AgentPresence = z.infer<typeof agentPresenceSchema>

/** What the API did with the agent's MatrixRTC membership for a presence report. */
export const agentPresenceResultSchema = z.object({
  matrixMembership: z.enum(AGENT_MATRIX_MEMBERSHIP_OUTCOMES),
})
export type AgentPresenceResult = z.infer<typeof agentPresenceResultSchema>

/**
 * What a student's page needs to join a session's call through embedded Element Call: a Matrix
 * login on a device issued for this session (revoked when it ends) and the call password.
 * Secret: never cached, never logged.
 */
export const matrixCallCredentialsSchema = z.object({
  homeserverUrl: z.url(),
  elementCallUrl: z.url(),
  userId: matrixUserIdSchema,
  deviceId: z.string().min(1),
  accessToken: z.string().min(1),
  roomId: z.string().min(1),
  /** Element Call shared-key password. */
  callPassword: z.string().min(1),
})
export type MatrixCallCredentials = z.infer<typeof matrixCallCredentialsSchema>

/**
 * Answer to `POST /sessions/:id/call`. `encrypted` tells the page to start Matrix encryption: each
 * participant of that call has their own media key, so there is no password.
 */
export const studentCallCredentialsSchema = z.discriminatedUnion('encrypted', [
  matrixCallCredentialsSchema.extend({ encrypted: z.literal(false) }),
  matrixCallCredentialsSchema.omit({ callPassword: true }).extend({ encrypted: z.literal(true) }),
])
export type StudentCallCredentials = z.infer<typeof studentCallCredentialsSchema>

/** Matrix Application Service transaction pushed by the homeserver (Matrix AS API v1). */
export const matrixTransactionSchema = z.object({
  events: z.array(z.looseObject({ type: z.string() })),
})
export type MatrixTransaction = z.infer<typeof matrixTransactionSchema>

export const matrixTransactionParamsSchema = z.object({ txnId: z.string().min(1) })

/**
 * Agent-only, `POST /sessions/:id/agent-call`: a Matrix login of MoniBot's call account on a new
 * device, for a session whose call room is encrypted. It replaces the session's earlier login and is
 * revoked when the session ends. `homeserverUrl` is the address servers use, not browsers.
 * Secret: never cached, never logged.
 */
export const agentCallCredentialsSchema = matrixCallCredentialsSchema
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
