import { createHash } from 'node:crypto'
import { version as agentsVersion } from '@livekit/agents'
import {
  buildTutorContextMessage,
  buildTutorSystemPrompt,
  type PipelineConfig,
  pipelineMismatches,
  type WorkerInferenceConfig,
  type WorkerInferenceV2,
  type WorkerPipelineConfig,
  type WorkerPipelineConfigV2,
} from '@monibot/types'

/**
 * Off, unlike the SDK's default: it asks the LLM before the turn is confirmed. With RAG that early
 * request is always thrown away, as retrieval changes the context, so it only doubles the requests;
 * without RAG it would favour that condition whenever the transcript arrives early.
 */
export const PREEMPTIVE_GENERATION = false

/** Both messages, the context one with and without material, as every word of them counts. */
const promptVersion = () =>
  createHash('sha256')
    .update(buildTutorSystemPrompt())
    .update(buildTutorContextMessage([]))
    .update(buildTutorContextMessage([{ documentTitle: 'título', content: 'trecho' }]))
    .digest('hex')
    .slice(0, 12)

const describeRun = (codeVersion: string | undefined) => ({
  codeVersion: codeVersion ?? null,
  agentsVersion,
  promptVersion: promptVersion(),
  preemptiveGeneration: PREEMPTIVE_GENERATION,
})

/** The same for a session with a v2 pipeline. */
export const describeInferenceV2 = (
  config: WorkerPipelineConfigV2,
  codeVersion: string | undefined
): WorkerInferenceV2 => ({ ...describeRun(codeVersion), config })

/** Everything that shapes this worker's answers to a session, to be recorded with it. */
export function describeInference(
  config: WorkerPipelineConfig,
  codeVersion: string | undefined
): WorkerInferenceConfig {
  return {
    ...describeRun(codeVersion),
    llmProvider: config.llmProvider,
    temperature: config.temperature,
    reasoningEffort: config.reasoningEffort,
    sttModel: config.sttModel,
    sttLanguage: config.sttLanguage,
    ttsModel: config.ttsModel,
    retrievalTopK: config.retrievalTopK,
    retrievalMinScore: config.retrievalMinScore,
  }
}

/**
 * What this worker would run differently from the v1 pipeline a session was created with. The
 * embedding model is not here: the API, which retrieves, checks it when it hands the session over.
 */
export function unsupportedPipelineFields(
  requested: PipelineConfig | undefined,
  config: WorkerPipelineConfig
): (keyof PipelineConfig)[] {
  return requested ? pipelineMismatches(requested, config) : []
}
