import { describe, expect, test } from 'bun:test'
import { type HostedLlm, workerInferenceConfigSchema, workerPipelineConfig } from '@monibot/types'
import { describeInference, unsupportedPipelineFields } from './inference-config'

const SPEECH = {
  WHISPER_MODEL: 'whisper',
  STT_LANGUAGE: 'pt',
  TTS_MODEL: 'piper',
  APP_COMMIT: undefined,
}
const HOSTED: HostedLlm = {
  baseUrl: 'https://llm.example/api/v1',
  apiKey: 'chave-secreta',
  model: 'grande',
  reasoningEffort: 'low',
}

describe('describeInference', () => {
  test('records where the hosted model ran, never its key', () => {
    const config = describeInference('grande', { env: SPEECH, hosted: HOSTED })
    expect(config).toMatchObject({ llmProvider: 'llm.example', reasoningEffort: 'low' })
    expect(JSON.stringify(config)).not.toContain(HOSTED.apiKey)
    expect(workerInferenceConfigSchema.parse(config)).toEqual(config)
  })

  test('a session recorded with a local model is not attributed to the hosted service', () => {
    const config = describeInference('llama3.1:8b', { env: SPEECH, hosted: HOSTED })
    expect(config).toMatchObject({ llmProvider: 'ollama', reasoningEffort: null })
  })
})

describe('unsupportedPipelineFields', () => {
  const pipelineOf = (llmModel: string, hosted?: HostedLlm) => ({
    versionId: crypto.randomUUID(),
    name: 'Pipeline',
    version: 1,
    config: {
      ...workerPipelineConfig(llmModel, { speech: SPEECH, hosted }),
      embeddingModel: 'nomic',
    },
  })

  test('a session from before the pipelines runs with whatever the worker has', () => {
    const session = { llmModel: 'antigo', pipeline: null }
    expect(unsupportedPipelineFields(session, { env: SPEECH, hosted: HOSTED })).toEqual([])
  })

  test('the pipeline this worker runs is accepted', () => {
    const session = { llmModel: 'grande', pipeline: pipelineOf('grande', HOSTED) }
    expect(unsupportedPipelineFields(session, { env: SPEECH, hosted: HOSTED })).toEqual([])
  })

  test('without the hosted service, its model would be sent to Ollama: refused', () => {
    const session = { llmModel: 'grande', pipeline: pipelineOf('grande', HOSTED) }
    expect(unsupportedPipelineFields(session, { env: SPEECH, hosted: undefined })).toEqual([
      'llmProvider',
      'reasoningEffort',
    ])
  })

  test('another voice than the one chosen is refused', () => {
    const session = { llmModel: 'llama', pipeline: pipelineOf('llama') }
    const env = { ...SPEECH, TTS_MODEL: 'outra' }
    expect(unsupportedPipelineFields(session, { env, hosted: undefined })).toEqual(['ttsModel'])
  })
})
