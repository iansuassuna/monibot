import { describe, expect, test } from 'bun:test'
import { type HostedLlm, workerInferenceConfigSchema } from '@monibot/types'
import { describeInference } from './inference-config'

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
