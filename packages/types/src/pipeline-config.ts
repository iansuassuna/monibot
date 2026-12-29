import { z } from 'zod'
import { RETRIEVAL_MAX_TOP_K, SPEECH_PLAYED_HZ } from './constants'
import { elevenLabsSttMode, isElevenLabsVoice } from './elevenlabs'
import { inferenceConfigSchema, workerInferenceConfigSchema } from './inference'
import { LLM_REASONING_EFFORTS } from './llm'
import { isOpenRouter, modelProviderIdSchema } from './openrouter'
import {
  type AdapterDescriptor,
  type ConnectedStage,
  type ConnectionVoice,
  type ModelOption,
  type PipelineConnection,
  type PipelineStage,
  pipelineRefSchema,
  STT_MODES,
  type SttMode,
} from './pipeline-adapters'
import { pipelineConfigSchema } from './pipelines'

const connectedStage = {
  adapterId: pipelineRefSchema,
  /** The revision and not the connection: a changed endpoint must not reach a saved version. */
  connectionRevisionId: pipelineRefSchema,
  model: z.string().trim().min(1),
}

/**
 * What each stage of a call runs with. The order of the stages is fixed. Every object is strict: a
 * setting this code does not know would otherwise be lost in silence, and so would a stray secret.
 */
export const pipelineConfigV2Schema = z.strictObject({
  schemaVersion: z.literal(2),
  vad: z.strictObject({ adapterId: pipelineRefSchema }),
  stt: z.strictObject({
    ...connectedStage,
    language: z.string().min(2),
    mode: z.enum(STT_MODES),
  }),
  /** Always present, and used only by sessions with RAG. */
  retrieval: z.strictObject({
    embeddings: z.strictObject(connectedStage),
    topK: z.number().int().min(1).max(RETRIEVAL_MAX_TOP_K),
    minScore: z.number().min(0).max(1),
  }),
  llm: z.strictObject({
    ...connectedStage,
    /** `null`: not sent. Some models that reason refuse any value but their own. */
    temperature: z.number().min(0).max(2).nullable(),
    /** `null`: the parameter is not sent, and the service decides. */
    reasoningEffort: z.enum(LLM_REASONING_EFFORTS).nullable(),
    /**
     * OpenRouter only: who runs the model. Absent, OpenRouter picks one for every request. Not
     * `null`, so that versions from before 2026-12-29 keep their fingerprint.
     */
    provider: modelProviderIdSchema.optional(),
  }),
  tts: z.strictObject({
    ...connectedStage,
    voice: z.string().min(1),
    /**
     * Speaches only: the rate its audio is asked for. Absent, a voice recorded at another rate is
     * played as if it were at 24,000 Hz, and faster than it was recorded. Not `null`, for the same
     * reason as `provider`.
     */
    sampleRateHz: z.literal(SPEECH_PLAYED_HZ).optional(),
  }),
})
export type PipelineConfigV2 = z.infer<typeof pipelineConfigV2Schema>

/**
 * The connections the worker talks to. Retrieval's is not one of them: the API embeds the question
 * itself.
 */
export const workerConnectionsOf = ({ stt, llm, tts }: PipelineConfigV2): string[] => [
  ...new Set([stt, llm, tts].map(({ connectionRevisionId }) => connectionRevisionId)),
]

/**
 * The voice a Piper model speaks with, which is in its name (`piper-pt_BR-faber-medium`). Others
 * get `alloy`, the name that every service compatible with OpenAI's API knows.
 */
export const voiceOfModel = (ttsModel: string): string =>
  /piper-[a-z]{2}_[A-Z]{2}-([^-]+)/.exec(ttsModel)?.[1] ?? 'alloy'

/**
 * Whether playing a voice as 24,000 Hz changes how it speaks. Piper's usual 22,050 Hz does not
 * count: 8.8% faster is how the study's voice was chosen.
 */
export const changesSpeech = (recordedHz: number): boolean =>
  Math.abs(SPEECH_PLAYED_HZ / recordedHz - 1) > 0.1

/** A configuration from the database: without `schemaVersion` it is from before v2. */
export const storedPipelineConfigSchema = z.union([
  pipelineConfigV2Schema,
  pipelineConfigSchema.extend({ schemaVersion: z.undefined().optional() }),
])
export type StoredPipelineConfig = z.infer<typeof storedPipelineConfigSchema>

/** The part the worker decides: the API embeds the question, so the API adds that part itself. */
export const workerPipelineConfigV2Schema = pipelineConfigV2Schema.extend({
  retrieval: pipelineConfigV2Schema.shape.retrieval.omit({ embeddings: true }),
})
export type WorkerPipelineConfigV2 = z.infer<typeof workerPipelineConfigV2Schema>

/** What a worker is about to run a session with, reported before it joins the call. */
export const workerInferenceV2Schema = z.strictObject({
  /** Commit the worker runs, with `-dirty` when files differ from it; `null` when unknown. */
  codeVersion: z.string().min(1).nullable(),
  agentsVersion: z.string().min(1),
  promptVersion: z.string().min(1),
  preemptiveGeneration: z.boolean(),
  /** What the clients were built with, never a copy of what was requested. */
  config: workerPipelineConfigV2Schema,
})
export type WorkerInferenceV2 = z.infer<typeof workerInferenceV2Schema>

/** What a session did run with, in every part that can change an answer or a latency. */
export const effectiveInferenceV2Schema = workerInferenceV2Schema.extend({
  config: pipelineConfigV2Schema,
  /** As in v1: `ollama`, or the host. The revision alone would not say it to who reads the data. */
  llmProvider: z.string().min(1),
})
export type EffectiveInferenceV2 = z.infer<typeof effectiveInferenceV2Schema>

/** Worker → API: v1's flat object in sessions whose pipeline is v1, or that have none. */
export const reportedInferenceSchema = z.union([
  workerInferenceV2Schema,
  workerInferenceConfigSchema,
])
export type ReportedInference = z.infer<typeof reportedInferenceSchema>

/** The report with the API's part, as the session keeps it. */
export const recordedInferenceSchema = z.union([effectiveInferenceV2Schema, inferenceConfigSchema])
export type RecordedInference = z.infer<typeof recordedInferenceSchema>

/** JSON with the keys of every object sorted. The order of a list is part of its value. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, nested: unknown) =>
    isRecord(nested)
      ? Object.fromEntries(Object.entries(nested).sort(([a], [b]) => (a < b ? -1 : 1)))
      : nested
  )
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function* settingsOf(value: unknown, path: string): Generator<[path: string, value: string]> {
  if (!isRecord(value)) {
    if (value !== undefined) yield [path, canonicalJson(value)]
    return
  }
  for (const [key, nested] of Object.entries(value)) {
    yield* settingsOf(nested, path ? `${path}.${key}` : key)
  }
}

/**
 * Paths of the settings that are not the same on both sides. Unlike v1's `pipelineMismatches`, a
 * setting that only one side has counts too. To check one stage, pass that stage from both.
 */
export function pipelineDifferences<Part extends object>(requested: Part, actual: unknown) {
  const wanted = new Map(settingsOf(requested, ''))
  const found = new Map(settingsOf(actual, ''))
  return [...new Set([...wanted.keys(), ...found.keys()])].filter(
    (path) => wanted.get(path) !== found.get(path)
  )
}

export const PIPELINE_ISSUE_CODES = [
  'adapter_unknown',
  'adapter_wrong_stage',
  'connection_unknown',
  'connection_wrong_adapter',
  'connection_wrong_stage',
  'connection_disabled',
  'credential_missing',
  'language_unsupported',
  'mode_unsupported',
  'reasoning_unsupported',
  'voice_unsupported',
  'embedding_model_not_indexed',
  /** The connection did not list this model: it may exist, or be a typing mistake. */
  'model_unverified',
  /** The service would drop it in silence, and the session would record a value nobody used. */
  'temperature_unsupported',
  'effort_unsupported',
  /** Seconds of silence in a call, unless an effort says otherwise. */
  'reasons_first',
  /** The connection did not list this voice: the account may still have it. */
  'voice_unverified',
  /** The voice's model does not speak the language of the call. */
  'speech_language_unsupported',
  /** Only Speaches is asked for a rate. */
  'sample_rate_unsupported',
  /** Recorded at a rate far from the one it is played at, and nothing asks for another. */
  'speech_rate_changed',
  /** Only OpenRouter has providers to choose from. */
  'provider_unsupported',
  /** Each answer may come from another version of the model, and nothing records which. */
  'provider_not_chosen',
] as const

/** One problem of a configuration, tied to the field to change. An `error` blocks publishing. */
export const pipelineIssueSchema = z.object({
  /** Path in the configuration, such as `stt.language`. */
  path: z.string().min(1),
  code: z.enum(PIPELINE_ISSUE_CODES),
  severity: z.enum(['error', 'warning']),
})
export type PipelineIssue = z.infer<typeof pipelineIssueSchema>

/** What a configuration is checked against. */
export interface PipelineCatalog {
  adapters: readonly AdapterDescriptor[]
  /** Every revision a configuration may still name, not only the current ones. */
  connections: readonly (PipelineConnection & { voices?: readonly ConnectionVoice[] | null })[]
  models: readonly ModelOption[]
  /** The model the course material is indexed with: another one cannot search it. */
  indexedEmbeddingModel: string
}

type Report = (
  path: string,
  code: PipelineIssue['code'],
  severity?: PipelineIssue['severity']
) => void

/**
 * How a model transcribes, of the ways its adapter has: what its connection said or, in ElevenLabs,
 * what its name tells.
 */
export function sttModesOf(
  { adapterId, model }: { adapterId: string; model: string },
  adapterModes: readonly SttMode[],
  listed: { modes: readonly SttMode[] | null } | undefined
): readonly SttMode[] {
  const own = listed?.modes ?? (adapterId === 'elevenlabs' ? [elevenLabsSttMode(model)] : null)
  return own ? adapterModes.filter((mode) => own.includes(mode)) : adapterModes
}

/** What the adapter and the model both allow; `null` when neither has a known limit. */
function bothAllow<T>(adapter: readonly T[] | null, model: readonly T[] | null | undefined) {
  if (!adapter) return model ?? null
  return model ? adapter.filter((value) => model.includes(value)) : adapter
}

const allows = <T>(allowed: readonly T[] | null, value: T) => !allowed || allowed.includes(value)

function findAdapter<Stage extends PipelineStage>(
  { adapters }: PipelineCatalog,
  stage: Stage,
  adapterId: string,
  report: Report
) {
  const ofStage = adapters.find(
    (adapter): adapter is Extract<AdapterDescriptor, { stage: Stage }> =>
      adapter.id === adapterId && adapter.stage === stage
  )
  if (!ofStage) {
    const exists = adapters.some(({ id }) => id === adapterId)
    report('adapterId', exists ? 'adapter_wrong_stage' : 'adapter_unknown')
  }
  return ofStage
}

function checkConnection(
  { connections }: PipelineCatalog,
  stage: ConnectedStage,
  { adapterId, connectionRevisionId }: { adapterId: string; connectionRevisionId: string },
  report: Report
) {
  const path = 'connectionRevisionId'
  const connection = connections.find(({ revisionId }) => revisionId === connectionRevisionId)
  if (!connection) return report(path, 'connection_unknown')
  if (connection.adapterId !== adapterId) return report(path, 'connection_wrong_adapter')
  if (!connection.stages.includes(stage)) return report(path, 'connection_wrong_stage')
  if (!connection.enabled) report(path, 'connection_disabled')
  if (connection.credential === 'missing') report(path, 'credential_missing')
}

/**
 * Everything that stops a configuration from running, or makes it run otherwise than expected.
 * Whether the services answer now is not part of it: that is each connection's `reachability`.
 */
export function validatePipelineConfig(
  config: PipelineConfigV2,
  catalog: PipelineCatalog
): PipelineIssue[] {
  const issues: PipelineIssue[] = []
  const reportIn =
    (prefix: string): Report =>
    (path, code, severity = 'error') => {
      issues.push({ path: `${prefix}.${path}`, code, severity })
    }

  /** The checks every connected stage shares. Without an adapter, the others mean nothing. */
  const check = <Stage extends ConnectedStage>(
    stage: Stage,
    selection: { adapterId: string; connectionRevisionId: string; model: string },
    report: Report
  ) => {
    const adapter = findAdapter(catalog, stage, selection.adapterId, report)
    if (!adapter) return undefined
    const before = issues.length
    checkConnection(catalog, stage, selection, report)
    const model = catalog.models.find(
      (option) =>
        option.stage === stage &&
        option.model === selection.model &&
        option.connectionRevisionId === selection.connectionRevisionId
    )
    // With a wrong connection, the model could only be missing from it.
    if (!model && issues.length === before) report('model', 'model_unverified', 'warning')
    return { adapter, model }
  }

  findAdapter(catalog, 'vad', config.vad.adapterId, reportIn('vad'))

  const reportStt = reportIn('stt')
  const stt = check('stt', config.stt, reportStt)
  if (stt) {
    const { language, mode } = config.stt
    const languages = bothAllow(stt.adapter.languages, stt.model?.languages)
    const [baseLanguage = language] = language.split(/[-_]/)
    if (!allows(languages, language) && !allows(languages, baseLanguage)) {
      reportStt('language', 'language_unsupported')
    }
    if (!sttModesOf(config.stt, stt.adapter.modes, stt.model).includes(mode)) {
      reportStt('mode', 'mode_unsupported')
    }
  }

  const reportEmbeddings = reportIn('retrieval.embeddings')
  const { embeddings } = config.retrieval
  if (check('embeddings', embeddings, reportEmbeddings)) {
    if (embeddings.model !== catalog.indexedEmbeddingModel) {
      reportEmbeddings('model', 'embedding_model_not_indexed')
    }
  }

  const reportLlm = reportIn('llm')
  const llm = check('llm', config.llm, reportLlm)
  const { reasoningEffort } = config.llm
  if (llm && reasoningEffort && !llm.adapter.reasoningEfforts.includes(reasoningEffort)) {
    reportLlm('reasoningEffort', 'reasoning_unsupported')
  }
  if (llm) {
    const endpoint = catalog.connections.find(
      ({ revisionId }) => revisionId === config.llm.connectionRevisionId
    )?.endpoint
    const hasProviders = endpoint !== undefined && isOpenRouter(endpoint)
    if (config.llm.provider && !hasProviders) reportLlm('provider', 'provider_unsupported')
    if (!config.llm.provider && hasProviders) {
      reportLlm('provider', 'provider_not_chosen', 'warning')
    }
  }
  const details = llm?.model?.details
  if (details) {
    // Warnings only: a service can be wrong about its own models.
    if (config.llm.temperature !== null && details.acceptsTemperature === false) {
      reportLlm('temperature', 'temperature_unsupported', 'warning')
    }
    if (reasoningEffort && !allows(details.reasoningEfforts, reasoningEffort)) {
      reportLlm('reasoningEffort', 'effort_unsupported', 'warning')
    }
    const { reasoning } = details
    if (reasoning === 'always' || (reasoning === 'by_default' && !reasoningEffort)) {
      reportLlm('reasoningEffort', 'reasons_first', 'warning')
    }
  }

  const reportTts = reportIn('tts')
  const tts = check('tts', config.tts, reportTts)
  if (tts) {
    if (!allows(bothAllow(tts.adapter.voices, tts.model?.voices), config.tts.voice)) {
      // A cloud service may take voices that it does not list, such as one's own.
      if (config.tts.adapterId === 'openai-compatible') {
        reportTts('voice', 'voice_unverified', 'warning')
      } else {
        reportTts('voice', 'voice_unsupported')
      }
    }
    if (config.tts.adapterId === 'elevenlabs') {
      const voices = catalog.connections.find(
        ({ revisionId }) => revisionId === config.tts.connectionRevisionId
      )?.voices
      if (!isElevenLabsVoice(config.tts.voice)) {
        reportTts('voice', 'voice_unsupported')
      } else if (voices?.length && !voices.some(({ id }) => id === config.tts.voice)) {
        reportTts('voice', 'voice_unverified', 'warning')
      }
    }
    if (config.tts.sampleRateHz !== undefined && config.tts.adapterId !== 'speaches') {
      reportTts('sampleRateHz', 'sample_rate_unsupported')
    }
    const recordedHz = tts.model?.sampleRateHz
    if (recordedHz && config.tts.sampleRateHz === undefined && changesSpeech(recordedHz)) {
      reportTts('sampleRateHz', 'speech_rate_changed', 'warning')
    }
    const [spoken = ''] = config.stt.language.split(/[-_]/)
    const languages = tts.model?.languages?.map((language) => language.split(/[-_]/)[0])
    if (languages && !languages.includes(spoken)) {
      reportTts('model', 'speech_language_unsupported', 'warning')
    }
  }

  return issues
}
