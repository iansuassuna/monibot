import { createHash } from 'node:crypto'
import { version as agentsVersion } from '@livekit/agents'
import {
  buildTutorContextMessage,
  buildTutorSystemPrompt,
  type HostedLlm,
  type PipelineConfig,
  pipelineMismatches,
  type TutoringSession,
  type WorkerInferenceConfig,
  workerPipelineConfig,
} from '@monibot/types'
import type { WorkerEnv } from './env'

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

interface InferenceSources {
  env: Pick<WorkerEnv, 'WHISPER_MODEL' | 'STT_LANGUAGE' | 'TTS_MODEL' | 'APP_COMMIT'>
  hosted: HostedLlm | undefined
}

/** Everything that shapes this worker's answers to a session, to be recorded with it. */
export function describeInference(
  llmModel: string,
  { env, hosted }: InferenceSources
): WorkerInferenceConfig {
  const config = workerPipelineConfig(llmModel, { speech: env, hosted })
  return {
    codeVersion: env.APP_COMMIT ?? null,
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
  { llmModel, pipeline }: Pick<TutoringSession, 'llmModel' | 'pipeline'>,
  { env, hosted }: InferenceSources
): (keyof PipelineConfig)[] {
  if (!pipeline) return []
  return pipelineMismatches(
    pipeline.config,
    workerPipelineConfig(llmModel, { speech: env, hosted })
  )
}
