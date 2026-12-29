import type { PinnedFetch } from '@monibot/outbound'
import { type WorkerPipelineConfig, workerPipelineConfig } from '@monibot/types'
import type { ElevenLabsSttSettings } from './elevenlabs-stt'
import type { ElevenLabsSettings } from './elevenlabs-transcriber'
import type { ElevenLabsTtsSettings } from './elevenlabs-tts'
import type { WorkerEnv } from './env'
import type { TutorLlmSettings } from './tutor-llm'
import type { TutorTtsSettings } from './tutor-tts'

export type InferenceEnv = Pick<
  WorkerEnv,
  'SPEACHES_BASE_URL' | 'OLLAMA_BASE_URL' | 'WHISPER_MODEL' | 'STT_LANGUAGE' | 'TTS_MODEL'
>

export type SttSettings =
  | {
      adapterId: 'speaches' | 'openai-compatible'
      mode: 'batch'
      baseURL: string
      apiKey: string
      model: string
      language: string
      fetch?: PinnedFetch
    }
  | ({ adapterId: 'elevenlabs'; mode: 'batch' } & ElevenLabsSttSettings)
  | ({ adapterId: 'elevenlabs'; mode: 'streaming' } & ElevenLabsSettings)

export type TtsSettings =
  | ({ adapterId: 'speaches' | 'openai-compatible' } & TutorTtsSettings)
  | ({ adapterId: 'elevenlabs' } & ElevenLabsTtsSettings)

/** What one session's clients are built with. It holds keys: never log, compare or record it. */
export interface ModelSettings {
  stt: SttSettings
  llm: { adapterId: 'ollama' | 'openai-compatible' } & TutorLlmSettings
  tts: TtsSettings
  retrieval: { topK: number; minScore: number }
}

/** A session without a v2 pipeline. Only `config` may be compared, logged or recorded. */
export interface ResolvedInference {
  config: WorkerPipelineConfig
  settings: ModelSettings
}

/**
 * The only place that turns the worker's environment into the models of a session without a v2
 * pipeline, so that what is recorded is what runs.
 */
export function resolveInference(llmModel: string, env: InferenceEnv): ResolvedInference {
  const config = workerPipelineConfig(llmModel, env)
  const speechURL = `${env.SPEACHES_BASE_URL}/v1`
  return {
    config,
    settings: {
      stt: {
        adapterId: 'speaches',
        mode: 'batch',
        baseURL: speechURL,
        apiKey: 'local',
        model: config.sttModel,
        language: config.sttLanguage,
      },
      llm: {
        adapterId: 'ollama',
        baseURL: `${env.OLLAMA_BASE_URL}/v1`,
        apiKey: 'ollama',
        model: config.llmModel,
        temperature: config.temperature,
        reasoningEffort: config.reasoningEffort,
        isHosted: false,
      },
      // Piper has one voice per model and ignores the name.
      tts: {
        adapterId: 'speaches',
        baseURL: speechURL,
        apiKey: 'local',
        model: config.ttsModel,
        voice: 'alloy',
      },
      retrieval: { topK: config.retrievalTopK, minScore: config.retrievalMinScore },
    },
  }
}
