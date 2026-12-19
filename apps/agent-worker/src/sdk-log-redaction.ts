import { log } from '@livekit/agents'

/**
 * Fields in which the LiveKit Agents SDK logs personal data: what the student said, what the agent
 * answered, tool calls. Since 1.9 several are logged at `info` and `warn`, so a log level alone no
 * longer keeps them out. A test compares this list with the installed SDK.
 */
export const SDK_TRANSCRIPT_FIELDS: readonly string[] = [
  'lk.pii.agent_name',
  'lk.pii.amd.transcript',
  'lk.pii.arguments',
  'lk.pii.audio_transcript',
  'lk.pii.avatar_id',
  'lk.pii.base_url',
  'lk.pii.call_id',
  'lk.pii.chat_ctx',
  'lk.pii.confirmed_keyterms',
  'lk.pii.data',
  'lk.pii.delegation_id',
  'lk.pii.destination_identity',
  'lk.pii.error',
  'lk.pii.event',
  'lk.pii.function_tool.arguments',
  'lk.pii.function_tool.output',
  'lk.pii.incomplete_details',
  'lk.pii.input_text',
  'lk.pii.instructions',
  'lk.pii.keyterms',
  'lk.pii.message',
  'lk.pii.name',
  'lk.pii.new_transcript',
  'lk.pii.output',
  'lk.pii.participant',
  'lk.pii.participant_identity',
  'lk.pii.pending_keyterms',
  'lk.pii.raw_data',
  'lk.pii.reason',
  'lk.pii.removed_keyterms',
  'lk.pii.response',
  'lk.pii.response.function_calls',
  'lk.pii.response.text',
  'lk.pii.room_name',
  'lk.pii.rpc.payload',
  'lk.pii.rpc.response',
  'lk.pii.sip.phoneNumber',
  'lk.pii.tool',
  'lk.pii.tool_call',
  'lk.pii.transcript',
  'lk.pii.type',
  'lk.pii.user_input',
  'lk.pii.user_message',
  'lk.pii.user_transcript',
  'lk.pii.ws_data',
]

/** Where the SDK keeps its process-wide logger (`@livekit/agents` `log_core`). */
const SDK_LOGGER_KEY = Symbol.for('@livekit/agents:logger')

/**
 * Makes the SDK's logger, and every child logger it creates from now on, print `[redacted]`
 * instead of those fields. Call it at the start of each job's `entry`: starting a job replaces the
 * SDK's logger, so an earlier call is lost.
 */
export function redactSdkTranscripts(): void {
  const redacted = log().child(
    {},
    {
      redact: { paths: SDK_TRANSCRIPT_FIELDS.map((field) => `["${field}"]`), censor: '[redacted]' },
    }
  )
  Reflect.set(globalThis, SDK_LOGGER_KEY, redacted)
}
