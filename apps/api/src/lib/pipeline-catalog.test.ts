import { describe, expect, test } from 'bun:test'
import {
  environmentConnections,
  type InferenceConfig,
  type PipelineConfigV2,
  pipelineConfigV2Schema,
  pipelineMismatches,
  type StoredPipelineConfig,
  workerPipelineConfig,
} from '@monibot/types'
import {
  availabilityOf,
  installationPipeline,
  neededFormerLlm,
  pipelineFingerprint,
  toConfigV2,
} from './pipeline-catalog'

const speech = { WHISPER_MODEL: 'whisper', STT_LANGUAGE: 'pt', TTS_MODEL: 'piper' }
const deployment = { speech, embeddingModel: 'nomic', llmModel: 'llama:8b', hasLocalLlm: true }
const { name, config } = installationPipeline(deployment)

const v2: PipelineConfigV2 = {
  schemaVersion: 2,
  vad: { adapterId: 'silero' },
  stt: {
    adapterId: 'speaches',
    connectionRevisionId: 'speech-r1',
    model: 'whisper',
    language: 'pt',
    mode: 'batch',
  },
  retrieval: {
    embeddings: { adapterId: 'ollama', connectionRevisionId: 'ollama-r1', model: 'nomic' },
    topK: 4,
    minScore: 0.35,
  },
  llm: {
    adapterId: 'openai-compatible',
    connectionRevisionId: 'hosted-r2',
    model: 'llama',
    temperature: 0.4,
    reasoningEffort: null,
  },
  tts: { adapterId: 'speaches', connectionRevisionId: 'speech-r1', model: 'piper', voice: 'a' },
}

test('a server without an LLM of its own has no default until one is chosen', () => {
  expect(installationPipeline(deployment).isDefault).toBe(true)
  expect(installationPipeline({ ...deployment, hasLocalLlm: false }).isDefault).toBe(false)
})

describe('pipelineFingerprint', () => {
  test('ignores the order of the keys, and changes with any value', () => {
    const reversed = Object.fromEntries(Object.entries(config).reverse()) as typeof config
    const print = pipelineFingerprint({ name, config })
    expect(pipelineFingerprint({ name, config: reversed })).toBe(print)
    expect(pipelineFingerprint({ name, config: { ...config, sttModel: 'outro' } })).not.toBe(print)
  })

  test('a v1 configuration keeps the fingerprint its recorded versions have', () => {
    expect(pipelineFingerprint({ name, config })).toBe(
      '64ba27f3d805ad62344d5adf967d58a43f2a5f50ff950be6d032713a21e24bb0'
    )
  })

  test('v2 ignores the order of the keys at every level', () => {
    const reverse = (value: object): object =>
      Object.fromEntries(
        Object.entries(value)
          .reverse()
          .map(([key, nested]) => [
            key,
            nested && typeof nested === 'object' ? reverse(nested) : nested,
          ])
      )
    const reversed = reverse(v2) as PipelineConfigV2
    expect(JSON.stringify(reversed)).not.toBe(JSON.stringify(v2))
    expect(pipelineFingerprint({ name: 'A', config: reversed })).toBe(
      pipelineFingerprint({ name: 'A', config: v2 })
    )
  })

  test('v2 changes with the name, a nested setting, and the stage a value is in', () => {
    const embeddings = { ...v2.retrieval.embeddings, connectionRevisionId: 'ollama-r2' }
    const prints = [
      { name: 'A', config: v2 },
      { name: 'B', config: v2 },
      { name: 'A', config: { ...v2, retrieval: { ...v2.retrieval, embeddings } } },
      { name: 'A', config: { ...v2, stt: { ...v2.stt, model: 'piper' } } },
      { name: 'A', config: { ...v2, tts: { ...v2.tts, model: 'whisper' } } },
    ].map(pipelineFingerprint)
    expect(new Set(prints).size).toBe(prints.length)
  })
})

describe('availabilityOf', () => {
  test('matches a model listed with the tag Ollama adds', () => {
    expect(availabilityOf(config, ['nomic:latest', 'llama:8b'])).toBe('available')
  })
  test('does not take another size of the model for it', () => {
    expect(availabilityOf(config, ['nomic:latest', 'llama:70b'])).toBe('model_missing')
  })
  test('needs the embeddings as much as the LLM', () => {
    expect(availabilityOf(config, ['llama:8b'])).toBe('model_missing')
  })
  test('an Ollama that does not answer is not one without models', () => {
    expect(availabilityOf(config, undefined)).toBe('service_unavailable')
  })
})

describe('toConfigV2', () => {
  const environment = environmentConnections({
    ollamaUrl: 'http://ollama:11434',
    speachesUrl: 'http://speaches:8000',
  })

  test('each model stays on the service it runs on, without its address', () => {
    const converted = pipelineConfigV2Schema.parse(toConfigV2(config, environment))
    const { stt, retrieval, llm, tts } = converted
    expect(
      [stt, retrieval.embeddings, llm, tts].map(({ model, connectionRevisionId }) => [
        model,
        connectionRevisionId.replace(/-[^-]+$/, ''),
      ])
    ).toEqual([
      ['whisper', 'env-speaches'],
      ['nomic', 'env-ollama'],
      ['llama:8b', 'env-ollama'],
      ['piper', 'env-speaches'],
    ])
    expect(JSON.stringify(converted)).not.toContain('://')
  })

  test('the voice is the one Piper speaks with, not the name the service ignores', () => {
    const spoken = { ...speech, TTS_MODEL: 'speaches-ai/piper-pt_BR-faber-medium' }
    const faber = installationPipeline({ ...deployment, speech: spoken })
    expect(toConfigV2(faber.config, environment).tts.voice).toBe('faber')
  })
})

describe('neededFormerLlm', () => {
  const sessionWith = (config: StoredPipelineConfig) => ({
    pipeline: { versionId: crypto.randomUUID(), name: 'A', version: 1, config },
    inferenceConfig: null,
  })
  const ran = (llmProvider: string) => ({ ...recorded, llmProvider })
  const recorded: InferenceConfig = {
    ...config,
    codeVersion: null,
    agentsVersion: '1',
    promptVersion: 'a',
    preemptiveGeneration: false,
  }
  const on = (connectionRevisionId: string): PipelineConfigV2 => ({
    ...v2,
    llm: { ...v2.llm, connectionRevisionId },
  })

  test('tells it in every way a session has recorded its LLM', () => {
    expect(neededFormerLlm(sessionWith({ ...config, llmProvider: 'llm.example' }))).toBe(true)
    expect(neededFormerLlm(sessionWith(on('env-hosted-llm-16f0')))).toBe(true)
    expect(neededFormerLlm({ pipeline: null, inferenceConfig: ran('llm.example') })).toBe(true)
  })

  test('a session with an LLM that is still here goes on', () => {
    expect(neededFormerLlm(sessionWith(config))).toBe(false)
    expect(neededFormerLlm({ pipeline: null, inferenceConfig: ran('ollama') })).toBe(false)
    expect(neededFormerLlm({ pipeline: null, inferenceConfig: null })).toBe(false)
  })

  test('the service of a connection is outside too, but its key is still here', () => {
    const { pipeline } = sessionWith(on(crypto.randomUUID()))
    expect(neededFormerLlm({ pipeline, inferenceConfig: ran('openrouter.ai') })).toBe(false)
  })
})

describe('pipelineMismatches', () => {
  test('a worker with the same settings matches', () => {
    expect(pipelineMismatches(config, workerPipelineConfig('llama:8b', speech))).toEqual([])
  })
  test('names what a worker with other settings would run differently', () => {
    const worker = workerPipelineConfig('llama:70b', { ...speech, TTS_MODEL: 'outra-voz' })
    expect(pipelineMismatches(config, worker).sort()).toEqual(['llmModel', 'ttsModel'])
  })
})
