import { describe, expect, test } from 'bun:test'
import { type HostedLlm, workerInferenceConfigSchema, workerPipelineConfig } from '@monibot/types'
import { describeInference, unsupportedPipelineFields } from './inference-config'

const SPEECH = { WHISPER_MODEL: 'whisper', STT_LANGUAGE: 'pt', TTS_MODEL: 'piper' }
const HOSTED: HostedLlm = {
  baseUrl: 'https://llm.example/api/v1',
  apiKey: 'chave-secreta',
  model: 'grande',
  reasoningEffort: 'low',
}

describe('describeInference', () => {
  test('records where the hosted model ran, never its key', () => {
    const config = describeInference(
      workerPipelineConfig('grande', { speech: SPEECH, hosted: HOSTED }),
      undefined
    )
    expect(config).toMatchObject({ llmProvider: 'llm.example', reasoningEffort: 'low' })
    expect(JSON.stringify(config)).not.toContain(HOSTED.apiKey)
    expect(workerInferenceConfigSchema.parse(config)).toEqual(config)
  })

  test('a session recorded with a local model is not attributed to the hosted service', () => {
    const config = describeInference(
      workerPipelineConfig('llama3.1:8b', { speech: SPEECH, hosted: HOSTED }),
      undefined
    )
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
    const worker = workerPipelineConfig('antigo', { speech: SPEECH, hosted: HOSTED })
    expect(unsupportedPipelineFields(null, worker)).toEqual([])
  })

  test('the pipeline this worker runs is accepted', () => {
    const worker = workerPipelineConfig('grande', { speech: SPEECH, hosted: HOSTED })
    expect(unsupportedPipelineFields(pipelineOf('grande', HOSTED), worker)).toEqual([])
  })

  test('without the hosted service, its model would be sent to Ollama: refused', () => {
    const worker = workerPipelineConfig('grande', { speech: SPEECH, hosted: undefined })
    expect(unsupportedPipelineFields(pipelineOf('grande', HOSTED), worker)).toEqual([
      'llmProvider',
      'reasoningEffort',
    ])
  })

  test.each([
    { changed: { WHISPER_MODEL: 'outro' }, field: 'sttModel' as const },
    { changed: { STT_LANGUAGE: 'en' }, field: 'sttLanguage' as const },
    { changed: { TTS_MODEL: 'outra' }, field: 'ttsModel' as const },
  ])('another $field than the one chosen is refused', ({ changed, field }) => {
    const worker = workerPipelineConfig('llama', {
      speech: { ...SPEECH, ...changed },
      hosted: undefined,
    })
    expect(unsupportedPipelineFields(pipelineOf('llama'), worker)).toEqual([field])
  })
})
