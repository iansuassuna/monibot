import { createHash } from 'node:crypto'
import type { TutoringSessionRow } from '@monibot/db'
import {
  canonicalJson,
  FORMER_ENVIRONMENT_LLM,
  LOCAL_LLM_PROVIDER,
  type PipelineCatalog,
  type PipelineConfig,
  type PipelineConfigV2,
  type PipelineConnection,
  type PipelineVersion,
  type SpeechEnv,
  type StoredPipelineConfig,
  validatePipelineConfig,
  voiceOfModel,
  workerPipelineConfig,
} from '@monibot/types'

export interface InstallationPipeline {
  key: 'local'
  name: string
  config: PipelineConfig
  isDefault: boolean
}

interface Deployment {
  speech: SpeechEnv
  embeddingModel: string
  llmModel: string
  /** Whether this server is meant to run an LLM. Without it, this pipeline is never the default. */
  hasLocalLlm: boolean
}

/** The configuration that needs nothing but this installation's own services. */
export function installationPipeline({
  speech,
  embeddingModel,
  llmModel,
  hasLocalLlm,
}: Deployment): InstallationPipeline {
  return {
    key: 'local',
    name: 'Local · Ollama',
    config: { ...workerPipelineConfig(llmModel, speech), embeddingModel },
    isDefault: hasLocalLlm,
  }
}

/**
 * Whether a session answered, or would, with the LLM the environment had until 2026-12-29. MoniBot
 * no longer has its key, and nothing takes its place.
 */
export function neededFormerLlm({
  pipeline,
  inferenceConfig,
}: Pick<TutoringSessionRow, 'pipeline' | 'inferenceConfig'>): boolean {
  const config = pipeline?.config
  if (config?.schemaVersion === 2) {
    return config.llm.connectionRevisionId.startsWith(FORMER_ENVIRONMENT_LLM)
  }
  const provider = config?.llmProvider ?? inferenceConfig?.llmProvider
  return provider !== undefined && provider !== LOCAL_LLM_PROVIDER
}

/** The installation's configuration in the terms of v2, over the environment's connections. */
export function toConfigV2(
  config: PipelineConfig,
  environment: readonly PipelineConnection[]
): PipelineConfigV2 {
  const on = (id: string) => {
    const connection = environment.find((known) => known.id === id)
    if (!connection) throw new Error(`The environment has no connection ${id}`)
    return { adapterId: connection.adapterId, connectionRevisionId: connection.revisionId }
  }
  const { temperature, reasoningEffort } = config
  return {
    schemaVersion: 2,
    vad: { adapterId: config.vadModel },
    stt: {
      ...on('env-speaches'),
      model: config.sttModel,
      language: config.sttLanguage,
      mode: 'batch',
    },
    retrieval: {
      embeddings: { ...on('env-ollama'), model: config.embeddingModel },
      topK: config.retrievalTopK,
      minScore: config.retrievalMinScore,
    },
    llm: {
      ...on('env-ollama'),
      model: config.llmModel,
      temperature,
      reasoningEffort,
    },
    tts: { ...on('env-speaches'), model: config.ttsModel, voice: voiceOfModel(config.ttsModel) },
  }
}

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex')

/**
 * The same for the same configuration, whatever the order of its keys. Recorded versions are found
 * by it, so what v1 gives can never change.
 */
export function pipelineFingerprint({
  name,
  config,
}: {
  name: string
  config: StoredPipelineConfig
}): string {
  if (config.schemaVersion === 2) return sha256(canonicalJson([name, config]))
  const entries = Object.entries(config).sort(([a], [b]) => (a < b ? -1 : 1))
  return sha256(JSON.stringify([name, entries]))
}

/**
 * Whether a published version can run now. A managed connection is not blocked by its last test,
 * which may be old: only what this API has just seen of the environment's own services counts.
 */
export function availabilityOfV2(
  config: PipelineConfigV2,
  catalog: PipelineCatalog
): PipelineVersion['availability'] {
  const issues = validatePipelineConfig(config, catalog)
  if (issues.some(({ severity }) => severity === 'error')) return 'needs_attention'
  const { stt, retrieval, llm, tts } = config
  const local = Object.entries({ stt, 'retrieval.embeddings': retrieval.embeddings, llm, tts })
    .map(([path, { connectionRevisionId }]) => ({
      path,
      connection: catalog.connections.find((known) => known.revisionId === connectionRevisionId),
    }))
    .filter(({ connection }) => connection?.source === 'environment')
  if (local.some(({ connection }) => connection?.reachability === 'unreachable')) {
    return 'service_unavailable'
  }
  const isMissing = local.some(({ path }) =>
    issues.some((issue) => issue.code === 'model_unverified' && issue.path === `${path}.model`)
  )
  return isMissing ? 'model_missing' : 'available'
}

/** Ollama lists a model without a tag as `name:latest`. */
const withTag = (model: string) => (model.includes(':') ? model : `${model}:latest`)

/** `installed`: what Ollama has, or undefined when it did not answer. */
export function availabilityOf(
  config: PipelineConfig,
  installed: readonly string[] | undefined
): PipelineVersion['availability'] {
  if (!installed) return 'service_unavailable'
  const present = new Set(installed.map(withTag))
  return [config.embeddingModel, config.llmModel].every((model) => present.has(withTag(model)))
    ? 'available'
    : 'model_missing'
}
