import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { initializeLogger, llm } from '@livekit/agents'
import { AudioFrame } from '@livekit/rtc-node'
import {
  environmentConnections,
  type HostedLlm,
  type PipelineConfigV2,
  type SessionConnections,
} from '@monibot/types'
import { type PipelineSources, resolvePipeline } from './resolved-pipeline'
import { createVoiceModels } from './voice-models'

initializeLogger({ pretty: false, level: 'silent' })

interface Received {
  path: string
  auth: string | null
  body: Record<string, unknown>
}
const received: Received[] = []
let refuse = false

const server = Bun.serve({
  port: 0,
  async fetch(request) {
    const path = new URL(request.url).pathname
    const isUpload = path.endsWith('/audio/transcriptions')
    const body = isUpload ? Object.fromEntries(await request.formData()) : await request.json()
    received.push({ path, auth: request.headers.get('authorization'), body })
    if (refuse)
      return Response.json({ error: { message: 'chave sk-uma, o que é' } }, { status: 401 })
    if (isUpload) return Response.json({ text: 'o que é um laço?' })
    if (path.endsWith('/audio/speech') || path.includes('/text-to-speech/')) {
      return new Response(new Uint8Array(4_800))
    }
    return new Response('data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } })
  },
})
afterAll(() => server.stop(true))
beforeEach(() => {
  received.length = 0
  refuse = false
})

const { origin } = server.url
const env = { SPEACHES_BASE_URL: `${origin}/speech`, OLLAMA_BASE_URL: `${origin}/ollama` }
const HOSTED: HostedLlm = { baseUrl: `${origin}/env/v1`, apiKey: 'sk-ambiente', model: 'qualquer' }
const MANAGED = '7b0c9b0e-6d0f-4c62-9a52-0d6f3a1f4c11'

const [speaches, ollama, hosted] = environmentConnections({
  ollamaUrl: env.OLLAMA_BASE_URL,
  speachesUrl: env.SPEACHES_BASE_URL,
  hosted: HOSTED,
}).map(({ adapterId, revisionId }) => ({ adapterId, connectionRevisionId: revisionId }))
if (!speaches || !ollama || !hosted) throw new Error('The environment has three connections')
const managed = { adapterId: 'openai-compatible', connectionRevisionId: MANAGED }

const pipeline = (llm: Partial<PipelineConfigV2['llm']> = {}): PipelineConfigV2 => ({
  schemaVersion: 2,
  vad: { adapterId: 'silero' },
  stt: { ...speaches, model: 'whisper', language: 'pt', mode: 'batch' },
  retrieval: { embeddings: { ...ollama, model: 'nomic' }, topK: 7, minScore: 0.25 },
  llm: { ...ollama, model: 'llama', temperature: 0.4, reasoningEffort: null, ...llm },
  tts: { ...speaches, model: 'piper', voice: 'faber' },
})

const sources = (
  connections: SessionConnections['connections'] = [],
  changes: Partial<PipelineSources> = {}
): PipelineSources => ({
  env,
  hosted: HOSTED,
  trusted: new Set([origin]),
  fetchConnections: async () => ({ connections }),
  ...changes,
})

const connection = (path: string, credential: string) => ({
  revisionId: MANAGED,
  adapterId: 'openai-compatible',
  endpoint: `${origin}/${path}`,
  credential,
})

const connOptions = { maxRetry: 0, retryIntervalMs: 0, timeoutMs: 5_000 }

/** Uses every model once, as a turn does. */
async function runTurn(config: PipelineConfigV2, from: PipelineSources) {
  const resolved = await resolvePipeline(config, from)
  const models = createVoiceModels(resolved.settings)
  const errors: unknown[] = []
  models.llm.on('error', ({ error }) => errors.push(error))
  const chatCtx = llm.ChatContext.empty()
  chatCtx.addMessage({ role: 'user', content: 'o que é um laço?' })
  const chat = Array.fromAsync(models.llm.chat({ chatCtx, connOptions })).catch(() => [])
  await chat
  if (!refuse) {
    const speech = new AudioFrame(new Int16Array(1_600), 16_000, 1, 1_600)
    await models.stt.recognize([speech], AbortSignal.timeout(5_000))
    await Array.fromAsync(models.tts.synthesize('Pense no problema.', connOptions))
  }
  await models.close()
  return { ...resolved, errors }
}

const chatOf = (prefix: string) =>
  received.find(({ path }) => path === `/${prefix}/chat/completions`)

const refusal = (config: PipelineConfigV2, from = sources()) =>
  resolvePipeline(config, from).then(
    () => 'accepted',
    (error: { settings?: string[] }) => error.settings
  )

describe('resolvePipeline', () => {
  test('what is recorded is what each service is asked for', async () => {
    const requested = pipeline()
    const { config } = await runTurn(requested, sources())
    const { embeddings: byTheApi, ...retrieval } = requested.retrieval
    expect(byTheApi.model).toBe('nomic')
    expect(config).toEqual({ ...requested, retrieval })
    expect(chatOf('ollama/v1')?.body).toMatchObject({ model: 'llama', temperature: 0.4 })
    const speech = received.find(({ path }) => path === '/speech/v1/audio/speech')
    expect(speech?.body).toMatchObject({ model: 'piper', voice: 'faber' })
    const heard = received.find(({ path }) => path === '/speech/v1/audio/transcriptions')
    expect(heard?.body).toMatchObject({ model: 'whisper', language: 'pt' })
  })

  test('the plugin neither adds nor drops a parameter of the LLM', async () => {
    const on = (config: Partial<PipelineConfigV2['llm']>) =>
      runTurn(pipeline({ ...hosted, ...config }), sources())
    await on({ model: 'gpt-5.1', temperature: 0.4, reasoningEffort: null })
    expect(chatOf('env/v1')?.body.temperature).toBe(0.4)
    expect(chatOf('env/v1')?.body).not.toHaveProperty('reasoning_effort')

    received.length = 0
    await on({ model: 'gpt-5.1', temperature: null, reasoningEffort: 'low' })
    expect(chatOf('env/v1')?.body.reasoning_effort).toBe('low')
    expect(chatOf('env/v1')?.body).not.toHaveProperty('temperature')

    received.length = 0
    await on({ model: 'llama', temperature: 0 })
    expect(chatOf('env/v1')?.body.temperature).toBe(0)
  })

  test('two sessions at once never use each other’s service or key', async () => {
    const [one, two] = await Promise.all([
      runTurn(pipeline({ ...managed, model: 'um' }), sources([connection('a/v1', 'sk-um')])),
      runTurn(pipeline({ ...managed, model: 'dois' }), sources([connection('b/v1', 'sk-dois')])),
    ])
    expect(chatOf('a/v1')).toMatchObject({ auth: 'Bearer sk-um', body: { model: 'um' } })
    expect(chatOf('b/v1')).toMatchObject({ auth: 'Bearer sk-dois', body: { model: 'dois' } })
    expect(received.filter(({ path }) => path.endsWith('/chat/completions'))).toHaveLength(2)
    expect(JSON.stringify([one.config, two.config])).not.toMatch(/sk-|http/)
  })

  test('the key of a connection goes to its own service only', async () => {
    await runTurn(pipeline(managed), sources([connection('a/v1', 'sk-um')]))
    const others = received.filter(({ path }) => !path.startsWith('/a/'))
    expect(others).toHaveLength(2)
    expect(JSON.stringify(others)).not.toContain('sk-um')
  })

  test('a refused request is not answered by another service, nor quoted', async () => {
    refuse = true
    const { errors } = await runTurn(pipeline(managed), sources([connection('a/v1', 'sk-um')]))
    expect(received.map(({ path }) => path)).toEqual(['/a/v1/chat/completions'])
    expect(errors).toHaveLength(1)
    expect(Bun.inspect(errors)).not.toMatch(/sk-um|o que é/)
  })

  test('an address that is no longer trusted gets nothing', async () => {
    const untrusted = sources([connection('a/v1', 'sk-um')], { trusted: new Set() })
    const { settings } = await resolvePipeline(pipeline(managed), untrusted)
    const send = settings.llm.fetch
    await expect(send?.(`${settings.llm.baseURL}/x`)).rejects.toThrow('refused')
    expect(received).toEqual([])
  })

  test('the API is only asked for connections this worker does not have', async () => {
    const fetchConnections = () => Promise.reject(new Error('Not needed'))
    expect(await refusal(pipeline(), sources([], { fetchConnections }))).toBe('accepted')
  })

  test('refuses what it would run differently, and names it', async () => {
    const elsewhere = { ...env, SPEACHES_BASE_URL: `${origin}/outro` }
    expect(await refusal(pipeline(), sources([], { env: elsewhere }))).toEqual([
      'stt.connectionRevisionId',
    ])
    expect(await refusal(pipeline(managed))).toEqual(['llm.connectionRevisionId'])
    expect(await refusal(pipeline({ ...ollama, adapterId: 'openai-compatible' }))).toEqual([
      'llm.adapterId',
    ])
    expect(await refusal(pipeline({ ...speaches }))).toEqual(['llm.adapterId'])
    const streaming = pipeline()
    streaming.stt.mode = 'streaming'
    expect(await refusal(streaming)).toEqual(['stt.mode'])
  })

  test('a provider is recorded only where the service would obey it', async () => {
    const chosen = pipeline({ ...managed, provider: 'deepinfra/fp8' })
    const at = (endpoint: string) =>
      sources([
        { revisionId: MANAGED, adapterId: 'openai-compatible', endpoint, credential: 'sk-um' },
      ])
    const { config, settings } = await resolvePipeline(chosen, at('https://openrouter.ai/api/v1'))
    expect(config.llm).toEqual(chosen.llm)
    expect(settings.llm.provider).toBe('deepinfra/fp8')
    expect(await refusal(chosen, at(`${origin}/a/v1`))).toEqual(['llm.provider'])
  })

  test('ElevenLabs transcribes live, and only live, with the pipeline’s own settings', async () => {
    const ELEVENLABS = '7b0c9b0e-6d0f-4c62-9a52-0d6f3a1f4c12'
    const live = (mode: 'batch' | 'streaming'): PipelineConfigV2 => ({
      ...pipeline(),
      stt: {
        adapterId: 'elevenlabs',
        connectionRevisionId: ELEVENLABS,
        model: 'scribe_v3_live',
        language: 'pt',
        mode,
      },
    })
    const connections = sources([
      {
        revisionId: ELEVENLABS,
        adapterId: 'elevenlabs',
        endpoint: 'https://api.elevenlabs.io',
        credential: 'chave-de-voz',
      },
    ])
    const { config, settings } = await resolvePipeline(live('streaming'), connections)
    expect(config.stt).toEqual(live('streaming').stt)
    expect(settings.stt).toMatchObject({
      mode: 'streaming',
      endpoint: 'https://api.elevenlabs.io',
      apiKey: 'chave-de-voz',
      model: 'scribe_v3_live',
      language: 'pt',
    })
    expect(JSON.stringify(config)).not.toContain('chave-de-voz')
    expect(await refusal(live('batch'), connections)).toEqual(['stt.mode'])

    // The same account also transcribes after the speech, with models of its own.
    const after = { ...live('batch'), stt: { ...live('batch').stt, model: 'scribe_v3' } }
    const resolved = await resolvePipeline(after, connections)
    expect(resolved.config.stt).toEqual(after.stt)
    expect(resolved.settings.stt).toMatchObject({ mode: 'batch', apiKey: 'chave-de-voz' })
    const neverLive = { ...after, stt: { ...after.stt, mode: 'streaming' as const } }
    expect(await refusal(neverLive, connections)).toEqual(['stt.mode'])
  })

  test("a voice of the connection's own account is asked for at the connection's address", async () => {
    const REVISION = 'a7f3d7f4-6d0c-4d2f-8f0e-1b7c3c0a9e11'
    const spoken: PipelineConfigV2 = {
      ...pipeline(),
      tts: {
        adapterId: 'elevenlabs',
        connectionRevisionId: REVISION,
        model: 'eleven_flash_v2_5',
        voice: 'voz1',
      },
    }
    const connections = sources([
      {
        revisionId: REVISION,
        adapterId: 'elevenlabs',
        endpoint: origin,
        credential: 'chave-de-voz',
      },
    ])
    const { config } = await runTurn(spoken, connections)
    expect(config.tts).toEqual(spoken.tts)
    expect(received.at(-1)).toMatchObject({
      path: '/v1/text-to-speech/voz1/stream',
      body: { text: 'Pense no problema.', model_id: 'eleven_flash_v2_5' },
    })
    expect(JSON.stringify(config)).not.toContain('chave-de-voz')

    // It would be ignored there, and recorded as used.
    const withRate = { ...spoken, tts: { ...spoken.tts, sampleRateHz: 24_000 as const } }
    expect(await refusal(withRate, connections)).toEqual(['tts.sampleRateHz'])
  })

  test('one connection may transcribe, answer and speak', async () => {
    const all: PipelineConfigV2 = {
      ...pipeline({ ...managed, model: 'grande' }),
      stt: { ...managed, model: 'whisper-large-v3', language: 'pt', mode: 'batch' },
      tts: { ...managed, model: 'azure/voz', voice: 'pt-BR-Luana' },
    }
    const connections = sources([connection('nuvem', 'sk-um')])
    const { config } = await runTurn(all, connections)
    expect(config).toMatchObject({ stt: all.stt, tts: all.tts })
    expect(received.map(({ path }) => path).toSorted()).toEqual([
      '/nuvem/audio/speech',
      '/nuvem/audio/transcriptions',
      '/nuvem/chat/completions',
    ])
    expect(new Set(received.map(({ auth }) => auth))).toEqual(new Set(['Bearer sk-um']))
    // Only Speaches converts, so it would be recorded and never done.
    const converted = { ...all, tts: { ...all.tts, sampleRateHz: 24_000 as const } }
    expect(await refusal(converted, connections)).toEqual(['tts.sampleRateHz'])
  })

  test('a sample rate is asked for only when the pipeline names one', async () => {
    const speechOf = () => received.find(({ path }) => path.endsWith('/audio/speech'))?.body
    await runTurn(pipeline(), sources())
    expect(speechOf()).toEqual({
      input: 'Pense no problema.',
      model: 'piper',
      voice: 'faber',
      response_format: 'pcm',
      speed: 1,
    })
    received.length = 0
    const requested = pipeline()
    const { config } = await runTurn(
      { ...requested, tts: { ...requested.tts, sampleRateHz: 24_000 } },
      sources()
    )
    expect(speechOf()?.sample_rate).toBe(24_000)
    expect(config.tts.sampleRateHz).toBe(24_000)
  })
})
