import { createHash } from 'node:crypto'
import {
  canonicalJson,
  type HostedLlm,
  LOCAL_LLM_PROVIDER,
  type PipelineConfig,
  type PipelineConfigV2,
  type PipelineVersion,
  type SpeechEnv,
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
    isDefault: !hosted,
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
  config: PipelineConfig | PipelineConfigV2
}): string {
  if ('schemaVersion' in config) return sha256(canonicalJson([name, config]))
  const entries = Object.entries(config).sort(([a], [b]) => (a < b ? -1 : 1))
  return sha256(JSON.stringify([name, entries]))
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
