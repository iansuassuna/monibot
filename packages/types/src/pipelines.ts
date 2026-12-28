import { z } from 'zod'
import { uuidSchema } from './common'
import { RETRIEVAL_DEFAULT_MIN_SCORE, RETRIEVAL_DEFAULT_TOP_K } from './constants'
import { inferenceConfigSchema } from './inference'
import { type HostedLlm, hostedLlmFor, TUTOR_TEMPERATURE } from './llm'

/** `llmProvider` of a model that runs in the deployment's own Ollama; any other value is a host. */
export const LOCAL_LLM_PROVIDER = 'ollama'

/**
 * Speech models, the same for every session of a deployment. Parsed by the API, which shows and
 * validates them, and by the agent worker, which runs them: the two must agree.
 */
export const speechEnvSchema = z.object({
  WHISPER_MODEL: z.string().min(1).default('Systran/faster-whisper-small'),
  STT_LANGUAGE: z.string().min(2).default('pt'),
  TTS_MODEL: z.string().min(1).default('speaches-ai/piper-pt_BR-faber-medium'),
})
export type SpeechEnv = z.infer<typeof speechEnvSchema>

/**
 * What a session is asked to run with. Names match `inferenceConfigSchema`, which records what the
 * worker reported it did run with. Never an address or a key: `llmProvider` is a host name at most.
 */
export const pipelineConfigSchema = inferenceConfigSchema
  .pick({
    llmProvider: true,
    temperature: true,
    reasoningEffort: true,
    embeddingModel: true,
    retrievalTopK: true,
    retrievalMinScore: true,
    sttModel: true,
    sttLanguage: true,
    ttsModel: true,
  })
  .extend({
    llmModel: z.string().min(1),
    speechService: z.string().min(1),
    vadModel: z.string().min(1),
  })
export type PipelineConfig = z.infer<typeof pipelineConfigSchema>

/** The part the worker decides; the embedding model is the API's, which does the retrieval. */
export type WorkerPipelineConfig = Omit<PipelineConfig, 'embeddingModel'>

/** What this deployment runs a session with, given its LLM. */
export function workerPipelineConfig(
  llmModel: string,
  { speech, hosted }: { speech: SpeechEnv; hosted: HostedLlm | undefined }
): WorkerPipelineConfig {
  const target = hostedLlmFor(llmModel, hosted)
  return {
    llmModel,
    llmProvider: target ? new URL(target.baseUrl).host : LOCAL_LLM_PROVIDER,
    temperature: TUTOR_TEMPERATURE,
    reasoningEffort: target?.reasoningEffort ?? null,
    retrievalTopK: RETRIEVAL_DEFAULT_TOP_K,
    retrievalMinScore: RETRIEVAL_DEFAULT_MIN_SCORE,
    speechService: 'speaches',
    vadModel: 'silero',
    sttModel: speech.WHISPER_MODEL,
    sttLanguage: speech.STT_LANGUAGE,
    ttsModel: speech.TTS_MODEL,
  }
}

/** Fields whose requested value is not the one that would run, or did. */
export function pipelineMismatches(
  requested: PipelineConfig,
  actual: Partial<PipelineConfig>
): (keyof PipelineConfig)[] {
  return pipelineConfigSchema
    .keyof()
    .options.filter((key) => key in actual && actual[key] !== requested[key])
}

/** The version a session was created with, copied into it: the catalog may change afterwards. */
export const sessionPipelineSchema = z.object({
  versionId: uuidSchema,
  name: z.string().min(1),
  version: z.number().int().positive(),
  config: pipelineConfigSchema,
})
export type SessionPipeline = z.infer<typeof sessionPipelineSchema>

export const PIPELINE_AVAILABILITIES = [
  'available',
  /** Ollama answers, but a model of the pipeline is not installed. */
  'model_missing',
  /** Ollama does not answer. */
  'service_unavailable',
] as const

/** Researchers only: a version this deployment can run now. Its configuration never changes. */
export const pipelineVersionSchema = sessionPipelineSchema.omit({ versionId: true }).extend({
  id: uuidSchema,
  /** The one the server uses when a request names neither a version nor a model. */
  isDefault: z.boolean(),
  availability: z.enum(PIPELINE_AVAILABILITIES),
})
export type PipelineVersion = z.infer<typeof pipelineVersionSchema>
