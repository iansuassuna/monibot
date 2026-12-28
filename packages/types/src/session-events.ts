import { z } from 'zod'
import { isoDateTimeSchema } from './common'
import { tutoringSessionStatusSchema } from './sessions'
import {
  agentSpeechEventSchema,
  agentStateEventSchema,
  studentSpeechEventSchema,
} from './telemetry'

/**
 * State of a session when its event stream opens. It carries no speech, answer, source or
 * experimental condition.
 */
export const sessionSnapshotSchema = z.object({
  status: tutoringSessionStatusSchema,
  /** When the first student joined the call; null if nobody has. */
  studentJoinedAt: isoDateTimeSchema.nullable(),
  /** Whether MoniBot is in the call. */
  agentPresent: z.boolean(),
  /** MoniBot's last reported state; null when unknown. */
  agentState: agentStateEventSchema.pick({ state: true, at: true }).nullable(),
})
export type SessionSnapshot = z.infer<typeof sessionSnapshotSchema>

/** The first student joined the call. */
export const sessionStudentJoinedSchema = z.object({ joinedAt: isoDateTimeSchema })

/** MoniBot arrived in the call (`present`) or left it. */
export const sessionAgentPresenceSchema = z.object({ present: z.boolean() })

export const sessionEndedSchema = z.object({ status: z.literal('ended') })

/**
 * Payload of each event of `GET /sessions/:id/events`, by SSE event name. `snapshot` always comes
 * first; the stream closes after `ended` or a snapshot of an ended session.
 */
export const sessionEventSchemas = {
  snapshot: sessionSnapshotSchema,
  'student-joined': sessionStudentJoinedSchema,
  'agent-presence': sessionAgentPresenceSchema,
  'agent-state': agentStateEventSchema,
  'agent-speech': agentSpeechEventSchema,
  'student-speech': studentSpeechEventSchema,
  ended: sessionEndedSchema,
} as const

export type SessionEventType = keyof typeof sessionEventSchemas
export type SessionEvent = {
  [Type in SessionEventType]: { type: Type; data: z.infer<(typeof sessionEventSchemas)[Type]> }
}[SessionEventType]
