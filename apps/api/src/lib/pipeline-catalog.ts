import { createHash } from 'node:crypto'
import {
  canonicalJson,
  type HostedLlm,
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

export interface OfferedPipeline {
  key: 'local' | 'hosted'
  name: string
  config: PipelineConfig
  isDefault: boolean
}

interface Deployment {
  speech: SpeechEnv
  embeddingModel: string
  localLlmModel: string
  /** Whether this server is meant to run an LLM. Without it, the local one is never the default. */
  hasLocalLlm: boolean
  hosted: HostedLlm | undefined
}

/**
 * The configurations this deployment can run a session with, the default one first. Only the LLM
 * varies: speech and retrieval are the same for the whole deployment.
 */
export function offeredPipelines({
  speech,
  embeddingModel,
  localLlmModel,
  hasLocalLlm,
  hosted,
}: Deployment): OfferedPipeline[] {
  const configFor = (llmModel: string): PipelineConfig => ({
    ...workerPipelineConfig(llmModel, { speech, hosted }),
    embeddingModel,
  })
  const local: OfferedPipeline = {
    key: 'local',
    name: 'Local · Ollama',
    config: configFor(localLlmModel),
    isDefault: !hosted && hasLocalLlm,
  }
  if (!hosted) return [local]
  const config = configFor(hosted.model)
  const remote: OfferedPipeline = {
    key: 'hosted',
    name: `Hospedada · ${config.llmProvider}`,
    config,
    isDefault: true,
  }
  // Under the same name, the model always runs on the hosted service.
  return hosted.model === localLlmModel ? [remote] : [remote, local]
}

/** A configuration from before v2 in the terms of v2, over the environment's own connections. */
export function toConfigV2(
  config: PipelineConfig,
  environment: readonly PipelineConnection[]
): PipelineConfigV2 {
  const on = (id: string) => {
    const connection = environment.find((known) => known.id === id)
    if (!connection) throw new Error(`The environment has no connection ${id}`)
    return { adapterId: connection.adapterId, connectionRevisionId: connection.revisionId }
  }
  const { llmProvider, temperature, reasoningEffort } = config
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
      ...on(llmProvider === LOCAL_LLM_PROVIDER ? 'env-ollama' : 'env-hosted-llm'),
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
    .filter(
      ({ connection }) =>
        connection?.source === 'environment' && connection.location === 'installation'
    )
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
  const needed = [config.embeddingModel]
  if (config.llmProvider === LOCAL_LLM_PROVIDER) needed.push(config.llmModel)
  const present = new Set(installed.map(withTag))
  return needed.every((model) => present.has(withTag(model))) ? 'available' : 'model_missing'
}
