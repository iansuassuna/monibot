import {
  LOCAL_LLM_PROVIDER,
  type PipelineConfig,
  RETRIEVAL_DEFAULT_MIN_SCORE,
  RETRIEVAL_DEFAULT_TOP_K,
  TUTOR_TEMPERATURE,
} from '@monibot/types'
import { create } from 'zustand'
import { devtools } from 'zustand/middleware'

/** A version of a made-up pipeline. Versions are only added, as on the server. */
export interface DemoVersion {
  version: number
  name: string
  config: PipelineConfig
}

export interface DemoPipeline {
  /** Never a UUID, so the API could not take it for a real version. */
  id: `demo-${string}`
  /** The newest first; never empty. */
  versions: readonly [DemoVersion, ...DemoVersion[]]
}

export const LLM_OPTIONS = [
  { provider: LOCAL_LLM_PROVIDER, model: 'llama3.1:8b' },
  { provider: LOCAL_LLM_PROVIDER, model: 'qwen2.5:14b' },
  { provider: LOCAL_LLM_PROVIDER, model: 'gemma3:12b' },
  { provider: 'llm.example', model: 'meta-llama/llama-3.1-8b-instruct' },
  { provider: 'llm.example', model: 'qwen/qwen-2.5-72b-instruct' },
]
export const EMBEDDING_OPTIONS = ['nomic-embed-text-v2-moe', 'bge-m3']
export const STT_OPTIONS = [
  'Systran/faster-whisper-small',
  'Systran/faster-whisper-medium',
  'deepdml/faster-whisper-large-v3-turbo-ct2',
]
export const TTS_OPTIONS = [
  'speaches-ai/piper-pt_BR-faber-medium',
  'speaches-ai/piper-pt_BR-edresson-low',
  'speaches-ai/piper-pt_BR-cadu-medium',
]

const BASE: PipelineConfig = {
  llmModel: 'llama3.1:8b',
  llmProvider: LOCAL_LLM_PROVIDER,
  temperature: TUTOR_TEMPERATURE,
  reasoningEffort: null,
  embeddingModel: 'nomic-embed-text-v2-moe',
  retrievalTopK: RETRIEVAL_DEFAULT_TOP_K,
  retrievalMinScore: RETRIEVAL_DEFAULT_MIN_SCORE,
  speechService: 'speaches',
  vadModel: 'silero',
  sttModel: 'Systran/faster-whisper-small',
  sttLanguage: 'pt',
  ttsModel: 'speaches-ai/piper-pt_BR-faber-medium',
}

function demo(slug: string, name: string, ...changes: Partial<PipelineConfig>[]): DemoPipeline {
  const [first, ...older] = [...changes].reverse().map((change, index) => ({
    version: changes.length - index,
    name,
    config: { ...BASE, ...change },
  }))
  return { id: `demo-${slug}`, versions: [first ?? { version: 1, name, config: BASE }, ...older] }
}

const INITIAL: readonly DemoPipeline[] = [
  demo(
    'transcricao',
    'Transcrição mais precisa',
    { sttModel: 'Systran/faster-whisper-medium' },
    {
      sttModel: 'deepdml/faster-whisper-large-v3-turbo-ct2',
    }
  ),
  demo('qwen', 'Modelo maior local', { llmModel: 'qwen2.5:14b' }),
  demo('gemma', 'Gemma com outra voz', {
    llmModel: 'gemma3:12b',
    ttsModel: 'speaches-ai/piper-pt_BR-cadu-medium',
  }),
  demo('hospedada', 'Resposta hospedada', {
    llmModel: 'qwen/qwen-2.5-72b-instruct',
    llmProvider: 'llm.example',
  }),
  demo(
    'busca',
    'Busca com mais trechos',
    { retrievalTopK: 6 },
    {
      retrievalTopK: 8,
      retrievalMinScore: 0.25,
      embeddingModel: 'bge-m3',
    }
  ),
]

interface DemoPipelinesStore {
  pipelines: readonly DemoPipeline[]
  create: (name: string, config: PipelineConfig) => DemoPipeline['id']
  /** Adds the next version; the earlier ones stay as they were. */
  saveVersion: (id: string, name: string, config: PipelineConfig) => void
  remove: (id: string) => void
  /** Puts a removed pipeline back where it was. */
  restore: (pipeline: DemoPipeline, index: number) => void
}

/** Lives in this tab's memory: no request is ever made with it, and a reload brings it back. */
export const useDemoPipelinesStore = create<DemoPipelinesStore>()(
  devtools(
    (set) => ({
      pipelines: INITIAL,
      create: (name, config) => {
        const id = `demo-${crypto.randomUUID().slice(0, 8)}` as const
        set(({ pipelines }) => ({
          pipelines: [{ id, versions: [{ version: 1, name, config }] }, ...pipelines],
        }))
        return id
      },
      saveVersion: (id, name, config) =>
        set(({ pipelines }) => ({
          pipelines: pipelines.map((pipeline) =>
            pipeline.id === id
              ? {
                  ...pipeline,
                  versions: [
                    { version: pipeline.versions[0].version + 1, name, config },
                    ...pipeline.versions,
                  ],
                }
              : pipeline
          ),
        })),
      remove: (id) =>
        set(({ pipelines }) => ({ pipelines: pipelines.filter((item) => item.id !== id) })),
      restore: (pipeline, index) =>
        set(({ pipelines }) => ({ pipelines: pipelines.toSpliced(index, 0, pipeline) })),
    }),
    { name: 'demo-pipelines-store' }
  )
)
