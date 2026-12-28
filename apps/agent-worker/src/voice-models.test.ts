import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { initializeLogger, llm } from '@livekit/agents'
import { AudioFrame } from '@livekit/rtc-node'
import type { HostedLlm } from '@monibot/types'
import { describeInference } from './inference-config'
import { resolveInference } from './resolved-inference'
import { createVoiceModels } from './voice-models'

initializeLogger({ pretty: false, level: 'silent' })

const received = new Map<string, Record<string, unknown>>()

/** Stands for the three servers: speech at the root, Ollama and the hosted LLM under a path each. */
const server = Bun.serve({
  port: 0,
  async fetch(request) {
    const { pathname } = new URL(request.url)
    if (pathname.endsWith('/audio/transcriptions')) {
      received.set(pathname, Object.fromEntries(await request.formData()))
      return Response.json({ text: 'o que é um laço?' })
    }
    received.set(pathname, (await request.json()) as Record<string, unknown>)
    if (pathname.endsWith('/audio/speech')) return new Response(new Uint8Array(4_800))
    return new Response('data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } })
  },
})
afterAll(() => server.stop(true))
beforeEach(() => received.clear())

const origin = server.url.origin
const env = {
  SPEACHES_BASE_URL: origin,
  OLLAMA_BASE_URL: `${origin}/ollama`,
  WHISPER_MODEL: 'whisper',
  STT_LANGUAGE: 'pt',
  TTS_MODEL: 'piper',
}
const HOSTED: HostedLlm = {
  baseUrl: `${origin}/hosted/v1`,
  apiKey: 'chave-secreta',
  model: 'vendor/model',
  reasoningEffort: 'low',
}
const connOptions = { maxRetry: 0, retryIntervalMs: 0, timeoutMs: 5_000 }

/** Uses every model once, as a turn does, and returns what is recorded of them. */
async function runTurn(llmModel: string) {
  const inference = resolveInference(llmModel, { env, hosted: HOSTED })
  const models = createVoiceModels(inference.settings)
  const speech = new AudioFrame(new Int16Array(1_600), 16_000, 1, 1_600)
  await models.stt.recognize([speech], AbortSignal.timeout(5_000))
  const chatCtx = llm.ChatContext.empty()
  chatCtx.addMessage({ role: 'user', content: 'o que é um laço?' })
  await Array.fromAsync(models.llm.chat({ chatCtx, connOptions }))
  await Array.fromAsync(models.tts.synthesize('Pense no problema.', connOptions))
  await models.close()
  return describeInference(inference.config, 'abc1234')
}

describe('createVoiceModels', () => {
  test.each([
    { llmModel: 'llama3.1:8b', path: '/ollama/v1/chat/completions', provider: 'ollama' },
    {
      llmModel: 'vendor/model',
      path: '/hosted/v1/chat/completions',
      provider: new URL(origin).host,
    },
  ])('what is recorded for $llmModel is what the servers are asked for', async (expected) => {
    const recorded = await runTurn(expected.llmModel)

    expect([...received.keys()].sort()).toEqual(
      [expected.path, '/v1/audio/speech', '/v1/audio/transcriptions'].sort()
    )
    const chat = received.get(expected.path)
    expect(chat?.model).toBe(expected.llmModel)
    const transcription = received.get('/v1/audio/transcriptions')
    expect(recorded).toMatchObject({
      llmProvider: expected.provider,
      temperature: chat?.temperature,
      reasoningEffort: chat?.reasoning_effort ?? null,
      sttModel: transcription?.model,
      sttLanguage: transcription?.language,
      ttsModel: received.get('/v1/audio/speech')?.model,
    })
    expect(recorded.sttModel).toBe('whisper')
    expect(JSON.stringify(recorded)).not.toContain(HOSTED.apiKey)
  })

  test('the voice keeps the settings the study runs with', async () => {
    await runTurn('llama3.1:8b')
    expect(received.get('/v1/audio/speech')).toEqual({
      input: 'Pense no problema.',
      model: 'piper',
      voice: 'alloy',
      response_format: 'pcm',
      speed: 1,
      sample_rate: 24_000,
    })
  })
})
