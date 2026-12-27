import { describe, expect, test } from 'bun:test'
import { type HostedLlm, pipelineMismatches, workerPipelineConfig } from '@monibot/types'
import { availabilityOf, offeredPipelines, pipelineFingerprint } from './pipeline-catalog'

const speech = { WHISPER_MODEL: 'whisper', STT_LANGUAGE: 'pt', TTS_MODEL: 'piper' }
const hosted: HostedLlm = {
  baseUrl: 'https://llm.example/api/v1',
  apiKey: 'chave-secreta',
  model: 'vendor/grande',
}
const deployment = { speech, embeddingModel: 'nomic', localLlmModel: 'llama:8b', hosted: undefined }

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
