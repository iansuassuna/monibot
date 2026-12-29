import { z } from 'zod'
import { isoDateTimeSchema } from './common'
import { LLM_REASONING_EFFORTS } from './llm'

/** Stages a model runs in, in the order of a call. Retrieval's model is `embeddings`. */
export const PIPELINE_STAGES = ['vad', 'stt', 'embeddings', 'llm', 'tts'] as const
export type PipelineStage = (typeof PIPELINE_STAGES)[number]

/** Voice detection runs inside the worker; every other stage talks to a service. */
export const CONNECTED_STAGES = ['stt', 'embeddings', 'llm', 'tts'] as const
export type ConnectedStage = (typeof CONNECTED_STAGES)[number]

/** `batch` transcribes speech that has ended; `streaming`, speech that is still going on. */
export const STT_MODES = ['batch', 'streaming'] as const
export type SttMode = (typeof STT_MODES)[number]

/**
 * Name of an adapter, a connection or one of its revisions. Too narrow for an address, so that one
 * never ends up in a configuration.
 */
export const pipelineRefSchema = z
  .string()
  .max(100)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/)

const adapterBase = { id: pipelineRefSchema, label: z.string().min(1) }

/**
 * What the code of one adapter can do in one stage. An adapter with two stages, such as speaches,
 * has two descriptors. In lists, `null` means no known limit.
 */
export const adapterDescriptorSchema = z.discriminatedUnion('stage', [
  z.object({ ...adapterBase, stage: z.literal('vad') }),
  z.object({
    ...adapterBase,
    stage: z.literal('stt'),
    languages: z.array(z.string().min(2)).nullable(),
    modes: z.array(z.enum(STT_MODES)).min(1),
    /** Hands over text before the speech ends. */
    interimText: z.boolean(),
  }),
  z.object({ ...adapterBase, stage: z.literal('embeddings') }),
  z.object({
    ...adapterBase,
    stage: z.literal('llm'),
    /** Values it sends; empty when it cannot send any. */
    reasoningEfforts: z.array(z.enum(LLM_REASONING_EFFORTS)),
  }),
  z.object({
    ...adapterBase,
    stage: z.literal('tts'),
    voices: z.array(z.string().min(1)).nullable(),
  }),
])
export type AdapterDescriptor = z.infer<typeof adapterDescriptorSchema>

/**
 * The adapters that exist in code, as they behave today. The API validates against this list and
 * the worker builds from it, so an adapter enters it together with its implementation.
 */
export const PIPELINE_ADAPTERS: readonly AdapterDescriptor[] = [
  { id: 'silero', stage: 'vad', label: 'Silero VAD' },
  {
    id: 'speaches',
    stage: 'stt',
    label: 'Speaches',
    languages: null,
    modes: ['batch'],
    interimText: false,
  },
  {
    id: 'elevenlabs',
    stage: 'stt',
    label: 'ElevenLabs',
    languages: null,
    modes: ['batch', 'streaming'],
    interimText: true,
  },
  {
    id: 'openai-compatible',
    stage: 'stt',
    label: 'API compatível com OpenAI',
    languages: null,
    modes: ['batch'],
    interimText: false,
  },
  { id: 'ollama', stage: 'embeddings', label: 'Ollama' },
  {
    id: 'ollama',
    stage: 'llm',
    label: 'Ollama',
    // It takes `minimal` as `low`.
    reasoningEfforts: ['none', 'low', 'medium', 'high'],
  },
  {
    id: 'openai-compatible',
    stage: 'llm',
    label: 'API compatível com OpenAI',
    reasoningEfforts: [...LLM_REASONING_EFFORTS],
  },
  { id: 'speaches', stage: 'tts', label: 'Speaches', voices: null },
  { id: 'elevenlabs', stage: 'tts', label: 'ElevenLabs', voices: null },
  { id: 'openai-compatible', stage: 'tts', label: 'API compatível com OpenAI', voices: null },
]

/** `external`: what the student says leaves the installation. */
export const CONNECTION_LOCATIONS = ['installation', 'external'] as const

/** `not_verified`: not tested since it was added, which says nothing against it. */
export const CONNECTION_REACHABILITIES = ['not_verified', 'reachable', 'unreachable'] as const

/** An address people may see: a credential in it would be shown with it. */
const endpointSchema = z.url({ protocol: /^https?$/ }).refine(
  (value) => {
    const { username, password, search, hash } = new URL(value)
    return !(username || password || search || hash)
  },
  { message: 'The endpoint cannot carry credentials, a query or a fragment' }
)

/**
 * Researchers only: what may be shown of one revision of a connection. The credential itself is in
 * no schema that reaches a browser.
 */
export const pipelineConnectionSchema = z.object({
  id: pipelineRefSchema,
  /** Another endpoint or protocol is another revision; another credential is not. */
  revisionId: pipelineRefSchema,
  name: z.string().min(1),
  /** `environment`: set by whoever deploys, read-only in MoniBot. */
  source: z.enum(['environment', 'managed']),
  adapterId: pipelineRefSchema,
  stages: z.array(z.enum(CONNECTED_STAGES)).min(1),
  endpoint: endpointSchema,
  location: z.enum(CONNECTION_LOCATIONS),
  credential: z.enum(['not_needed', 'missing', 'set']),
  enabled: z.boolean(),
  /** From the API's last test. The worker may be on another network. */
  reachability: z.enum(CONNECTION_REACHABILITIES),
  checkedAt: isoDateTimeSchema.nullable(),
})
export type PipelineConnection = z.infer<typeof pipelineConnectionSchema>

/** Whether a model reasons before answering, which is silence in a call. */
export const REASONING_MODES = [
  'never',
  'when_asked',
  /** It can, and the service does not say whether it does by itself. */
  'optional',
  'by_default',
  'always',
] as const
export type ReasoningMode = (typeof REASONING_MODES)[number]

/** What a service tells of a model, to choose it by. `null`: the service does not say. */
export const modelDetailsSchema = z.object({
  /** As the service writes it. */
  name: z.string().min(1).nullable(),
  /** The most the model can read. A server may be set to less. */
  contextTokens: z.number().int().positive().nullable(),
  /** In US dollars. */
  pricePerMillionTokens: z
    .object({ input: z.number().nonnegative(), output: z.number().nonnegative() })
    .nullable(),
  /** A service may drop a temperature the model does not accept without an error. */
  acceptsTemperature: z.boolean().nullable(),
  reasoning: z.enum(REASONING_MODES).nullable(),
  /** The efforts it accepts, among the ones a pipeline can ask for. */
  reasoningEfforts: z.array(z.enum(LLM_REASONING_EFFORTS)).nullable(),
  /** The day the service stops offering it. */
  retiresOn: z.iso.date().nullable(),
})
export type ModelDetails = z.infer<typeof modelDetailsSchema>

/**
 * A model a connection is known to offer. The limits narrow the adapter's and never widen them;
 * `null` means unknown, and the adapter's own apply.
 */
export const modelOptionSchema = z.object({
  connectionRevisionId: pipelineRefSchema,
  stage: z.enum(CONNECTED_STAGES),
  model: z.string().min(1),
  languages: z.array(z.string().min(2)).nullable(),
  modes: z.array(z.enum(STT_MODES)).nullable(),
  interimText: z.boolean().nullable(),
  voices: z.array(z.string().min(1)).nullable(),
  sampleRateHz: z.number().int().positive().nullable(),
  /** Absent when the service tells none, and in lists stored before 2026-12-29. */
  details: modelDetailsSchema.optional(),
})
export type ModelOption = z.infer<typeof modelOptionSchema>

/** A voice that any model of its connection can speak with. `null`: the service does not say. */
export const connectionVoiceSchema = z.object({
  /** What a pipeline records and the service is asked for. */
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1).nullable(),
  /** The next three as the service writes them, in English. */
  gender: z.string().min(1).nullable(),
  age: z.string().min(1).nullable(),
  accent: z.string().min(1).nullable(),
  /** The ones it was made for. A model may speak others with it, with an accent. */
  languages: z.array(z.string().min(2)).nullable(),
})
export type ConnectionVoice = z.infer<typeof connectionVoiceSchema>
