import { describe, expect, test } from 'bun:test'
import { workerInferenceConfigSchema, workerPipelineConfig } from '@monibot/types'
import { describeInference, unsupportedPipelineFields } from './inference-config'

const SPEECH = { WHISPER_MODEL: 'whisper', STT_LANGUAGE: 'pt', TTS_MODEL: 'piper' }

test('describeInference records everything the API demands', () => {
  const config = describeInference(workerPipelineConfig('llama3.1:8b', SPEECH), undefined)
  expect(config).toMatchObject({ llmProvider: 'ollama', reasoningEffort: null })
  expect(workerInferenceConfigSchema.parse(config)).toEqual(config)
})

describe('unsupportedPipelineFields', () => {
  const worker = workerPipelineConfig('llama', SPEECH)
  const pipeline = { ...worker, embeddingModel: 'nomic' }

  test('a session from before the pipelines runs with whatever the worker has', () => {
    expect(unsupportedPipelineFields(undefined, worker)).toEqual([])
  })

  test('the pipeline this worker runs is accepted', () => {
    expect(unsupportedPipelineFields(pipeline, worker)).toEqual([])
  })

  test('the model of another service would be sent to Ollama: refused', () => {
    const elsewhere = { ...pipeline, llmProvider: 'llm.example', reasoningEffort: 'low' as const }
    expect(unsupportedPipelineFields(elsewhere, worker)).toEqual(['llmProvider', 'reasoningEffort'])
  })

  test.each([
    { changed: { WHISPER_MODEL: 'outro' }, field: 'sttModel' as const },
    { changed: { STT_LANGUAGE: 'en' }, field: 'sttLanguage' as const },
    { changed: { TTS_MODEL: 'outra' }, field: 'ttsModel' as const },
  ])('another $field than the one chosen is refused', ({ changed, field }) => {
    const other = workerPipelineConfig('llama', { ...SPEECH, ...changed })
    expect(unsupportedPipelineFields(pipeline, other)).toEqual([field])
  })
})
