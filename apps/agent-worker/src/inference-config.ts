import { createHash } from 'node:crypto'
import { version as agentsVersion } from '@livekit/agents'
import {
  buildTutorContextMessage,
  buildTutorSystemPrompt,
  type HostedLlm,
  hostedLlmFor,
  RETRIEVAL_DEFAULT_MIN_SCORE,
  RETRIEVAL_DEFAULT_TOP_K,
  TUTOR_TEMPERATURE,
  type WorkerInferenceConfig,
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
  const target = hostedLlmFor(llmModel, hosted)
  return {
    codeVersion: env.APP_COMMIT ?? null,
    agentsVersion,
    promptVersion: promptVersion(),
    llmProvider: target ? new URL(target.baseUrl).host : 'ollama',
    temperature: TUTOR_TEMPERATURE,
    reasoningEffort: target?.reasoningEffort ?? null,
    preemptiveGeneration: PREEMPTIVE_GENERATION,
    sttModel: env.WHISPER_MODEL,
    sttLanguage: env.STT_LANGUAGE,
    ttsModel: env.TTS_MODEL,
    retrievalTopK: RETRIEVAL_DEFAULT_TOP_K,
    retrievalMinScore: RETRIEVAL_DEFAULT_MIN_SCORE,
  }
}
