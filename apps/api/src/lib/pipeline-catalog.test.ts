import { describe, expect, test } from 'bun:test'
import {
  environmentConnections,
  type HostedLlm,
  type PipelineConfigV2,
  pipelineConfigV2Schema,
  pipelineMismatches,
  workerPipelineConfig,
} from '@monibot/types'
import {
  availabilityOf,
  offeredPipelines,
  pipelineFingerprint,
  toConfigV2,
} from './pipeline-catalog'

const speech = { WHISPER_MODEL: 'whisper', STT_LANGUAGE: 'pt', TTS_MODEL: 'piper' }
const hosted: HostedLlm = {
  baseUrl: 'https://llm.example/api/v1',
  apiKey: 'chave-secreta',
  model: 'vendor/grande',
}
const deployment = {
  speech,
  embeddingModel: 'nomic',
  localLlmModel: 'llama:8b',
  hasLocalLlm: true,
  hosted: undefined,
}

const only = (pipelines: ReturnType<typeof offeredPipelines>) => {
  const [first] = pipelines
  if (!first) throw new Error('No pipeline offered')
  return first
}

describe('offeredPipelines', () => {
  test('without a hosted model, only the local one is offered', () => {
    expect(offeredPipelines(deployment)).toHaveLength(1)
    expect(only(offeredPipelines(deployment))).toMatchObject({ key: 'local', isDefault: true })
  })

  test('a hosted model becomes the default, and exactly one pipeline is', () => {
    const offered = offeredPipelines({ ...deployment, hosted })
    expect(offered.map(({ key, isDefault }) => [key, isDefault])).toEqual([
      ['hosted', true],
      ['local', false],
    ])
    expect(offered.map(({ config }) => config.llmProvider)).toEqual(['llm.example', 'ollama'])
  })

  test('a server without an LLM of its own has no default until one is chosen', () => {
    const [local] = offeredPipelines({ ...deployment, hasLocalLlm: false })
    expect(local).toMatchObject({ key: 'local', isDefault: false })
  })

  test('the key and the address of the hosted service stay out', () => {
    const text = JSON.stringify(offeredPipelines({ ...deployment, hosted }))
    expect(text).not.toContain(hosted.apiKey)
    expect(text).not.toContain('/api/v1')
  })

  test('a local model with the hosted one’s name is not offered: it would run hosted', () => {
    const offered = offeredPipelines({ ...deployment, localLlmModel: hosted.model, hosted })
    expect(offered.map(({ key }) => key)).toEqual(['hosted'])
  })
})

describe('pipelineFingerprint', () => {
  test('ignores the order of the keys, and changes with any value', () => {
    const { name, config } = only(offeredPipelines(deployment))
    const reversed = Object.fromEntries(Object.entries(config).reverse()) as typeof config
    const print = pipelineFingerprint({ name, config })
    expect(pipelineFingerprint({ name, config: reversed })).toBe(print)
    expect(pipelineFingerprint({ name, config: { ...config, sttModel: 'outro' } })).not.toBe(print)
  })

  test('a v1 configuration keeps the fingerprint its recorded versions have', () => {
    expect(pipelineFingerprint(only(offeredPipelines(deployment)))).toBe(
      '64ba27f3d805ad62344d5adf967d58a43f2a5f50ff950be6d032713a21e24bb0'
    )
  })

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
  const { config } = only(offeredPipelines(deployment))
  const remote = only(offeredPipelines({ ...deployment, hosted })).config

  test('matches a model listed with the tag Ollama adds', () => {
    expect(availabilityOf(config, ['nomic:latest', 'llama:8b'])).toBe('available')
  })
  test('does not take another size of the model for it', () => {
    expect(availabilityOf(config, ['nomic:latest', 'llama:70b'])).toBe('model_missing')
  })
  test('a hosted model needs only the embeddings in Ollama', () => {
    expect(availabilityOf(remote, ['nomic:latest'])).toBe('available')
    expect(availabilityOf(remote, [])).toBe('model_missing')
  })
  test('an Ollama that does not answer is not one without models', () => {
    expect(availabilityOf(remote, undefined)).toBe('service_unavailable')
  })
})

describe('toConfigV2', () => {
  const environment = environmentConnections({
    ollamaUrl: 'http://ollama:11434',
    speachesUrl: 'http://speaches:8000',
    hosted,
  })

  test('each model stays on the service it runs on, without its address or key', () => {
    const converted = offeredPipelines({ ...deployment, hosted }).map(({ config }) =>
      pipelineConfigV2Schema.parse(toConfigV2(config, environment))
    )
    expect(
      converted.map(({ llm }) => [llm.model, llm.connectionRevisionId.replace(/-[^-]+$/, '')])
    ).toEqual([
      ['vendor/grande', 'env-hosted-llm'],
      ['llama:8b', 'env-ollama'],
    ])
    expect(JSON.stringify(converted)).not.toMatch(/chave-secreta|llm\.example|:\/\//)
  })

  test('the address of an LLM in the environment is offered for nothing else', () => {
    const own = environment.find(({ id }) => id === 'env-hosted-llm')
    expect(own?.stages).toEqual(['llm'])
  })

  test('the voice is the one Piper speaks with, not the name the service ignores', () => {
    const spoken = { ...speech, TTS_MODEL: 'speaches-ai/piper-pt_BR-faber-medium' }
    const { config } = only(offeredPipelines({ ...deployment, speech: spoken }))
    expect(toConfigV2(config, environment).tts.voice).toBe('faber')
  })
})

describe('pipelineMismatches', () => {
  const { config } = only(offeredPipelines(deployment))

  test('a worker with the same settings matches', () => {
    expect(
      pipelineMismatches(config, workerPipelineConfig('llama:8b', { speech, hosted: undefined }))
    ).toEqual([])
  })
  test('names what a worker with other settings would run differently', () => {
    const worker = workerPipelineConfig('llama:8b', {
      speech: { ...speech, TTS_MODEL: 'outra-voz' },
      hosted: { ...hosted, model: 'llama:8b' },
    })
    expect(pipelineMismatches(config, worker).sort()).toEqual(['llmProvider', 'ttsModel'])
  })
})
