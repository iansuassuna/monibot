import { createHash } from 'node:crypto'
import { version as agentsVersion } from '@livekit/agents'
import {
  buildTutorContextMessage,
  buildTutorSystemPrompt,
  type PipelineConfig,
  pipelineMismatches,
  type TutoringSession,
  type WorkerInferenceConfig,
  type WorkerPipelineConfig,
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

/** Everything that shapes this worker's answers to a session, to be recorded with it. */
export function describeInference(
  config: WorkerPipelineConfig,
  codeVersion: string | undefined
): WorkerInferenceConfig {
  return {
    codeVersion: codeVersion ?? null,
    agentsVersion,
    promptVersion: promptVersion(),
    llmProvider: config.llmProvider,
    temperature: config.temperature,
    reasoningEffort: config.reasoningEffort,
    preemptiveGeneration: PREEMPTIVE_GENERATION,
    sttModel: config.sttModel,
    sttLanguage: config.sttLanguage,
    ttsModel: config.ttsModel,
    retrievalTopK: config.retrievalTopK,
    retrievalMinScore: config.retrievalMinScore,
  }
}

/**
 * What this worker would run differently from the pipeline the session was created with. The
 * embedding model is not here: the API, which retrieves, checks it when it hands the session over.
 */
export function unsupportedPipelineFields(
  pipeline: TutoringSession['pipeline'],
  config: WorkerPipelineConfig
): (keyof PipelineConfig)[] {
  return pipeline ? pipelineMismatches(pipeline.config, config) : []
}
