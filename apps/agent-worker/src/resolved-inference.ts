import {
  type HostedLlm,
  hostedLlmFor,
  type WorkerPipelineConfig,
  workerPipelineConfig,
} from '@monibot/types'
import type { WorkerEnv } from './env'
import type { TutorLlmSettings } from './tutor-llm'

export interface InferenceSources {
  env: Pick<
    WorkerEnv,
    'SPEACHES_BASE_URL' | 'OLLAMA_BASE_URL' | 'WHISPER_MODEL' | 'STT_LANGUAGE' | 'TTS_MODEL'
  >
  hosted: HostedLlm | undefined
}

/**
 * What one session's models are built with. It holds the LLM's key: only `config` may be compared,
 * logged or recorded.
 */
export interface ResolvedInference {
  config: WorkerPipelineConfig
  stt: { baseURL: string; model: string; language: string }
  llm: TutorLlmSettings
  tts: { baseURL: string; model: string }
}

/**
 * The only place that turns the worker's environment into a session's models, so that what is
 * recorded is what runs.
 */
export function resolveInference(
  llmModel: string,
  { env, hosted }: InferenceSources
): ResolvedInference {
  const config = workerPipelineConfig(llmModel, { speech: env, hosted })
  const target = hostedLlmFor(llmModel, hosted)
  const speechURL = `${env.SPEACHES_BASE_URL}/v1`
  return {
    config,
    stt: { baseURL: speechURL, model: config.sttModel, language: config.sttLanguage },
    llm: {
      baseURL: target?.baseUrl ?? `${env.OLLAMA_BASE_URL}/v1`,
      apiKey: target?.apiKey ?? 'ollama',
      model: config.llmModel,
      temperature: config.temperature,
      reasoningEffort: config.reasoningEffort,
      isHosted: target !== undefined,
    },
    tts: { baseURL: speechURL, model: config.ttsModel },
  }
}
