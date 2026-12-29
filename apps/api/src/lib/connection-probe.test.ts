import { afterEach, describe, expect, test } from 'bun:test'
import {
  createPinnedConnect,
  createPinnedFetch,
  type PinnedFetch,
  parseTrustedEndpoints,
} from '@monibot/outbound'
import { modelByName } from './audio-models'
import { probeConnection } from './connection-probe'

const servers: { stop: (now: boolean) => unknown }[] = []
const serve = (fetch: (request: Request) => Response | Promise<Response>) => {
  const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch })
  servers.push(server)
  return `http://127.0.0.1:${server.port}`
}
afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true)
})

const probe = (
  endpoint: string,
  {
    adapterId = 'openai-compatible',
    credential,
    timeoutMs,
  }: Partial<{
    adapterId: string
    credential: string
    timeoutMs: number
  }> = {}
) =>
  probeConnection({
    adapterId,
    endpoint,
    credential,
    fetch: createPinnedFetch({ trusted: parseTrustedEndpoints(new URL(endpoint).origin) }),
    connect: createPinnedConnect({ trusted: parseTrustedEndpoints(new URL(endpoint).origin) }),
    timeoutMs,
  })

const listing = (...ids: string[]) => Response.json({ data: ids.map((id) => ({ id })) })
const isAuthorized = (request: Request) => request.headers.get('authorization') === 'Bearer certa'

describe('probeConnection', () => {
  test('a service that checks the key proves it; a wrong one is refused', async () => {
    const endpoint = serve((request) =>
      isAuthorized(request) ? listing('m1') : new Response(null, { status: 401 })
    )
    expect(await probe(`${endpoint}/v1`, { credential: 'certa' })).toMatchObject({
      reachability: 'reachable',
      problem: null,
      credentialProved: true,
      models: [{ stage: 'llm', model: 'm1' }],
    })
    expect(await probe(`${endpoint}/v1`, { credential: 'errada' })).toMatchObject({
      reachability: 'reachable',
      problem: 'unauthorized',
      credentialProved: false,
    })
  })

  test('a service that lists its models to anyone proves no key', async () => {
    const endpoint = serve(() => listing('m1'))
    expect(await probe(`${endpoint}/v1`, { credential: 'errada' })).toMatchObject({
      problem: null,
      credentialProved: false,
    })
    expect(await probe(`${endpoint}/v1`)).toMatchObject({ problem: null, credentialProved: null })
  })

  test('never repeats what the service said: it could quote the key', async () => {
    const endpoint = serve((request) =>
      Response.json({ error: request.headers.get('authorization') }, { status: 500 })
    )
    const result = await probe(endpoint, { credential: 'certa' })
    expect(result.problem).toBe('bad_status')
    expect(JSON.stringify(result)).not.toContain('certa')
  })

  test('tells a wrong path, a page that is not the protocol and silence apart', async () => {
    expect((await probe(serve(() => new Response(null, { status: 404 })))).problem).toBe(
      'wrong_path'
    )
    expect((await probe(serve(() => new Response('<html>')))).problem).toBe('bad_response')
    expect((await probe(serve(() => Response.json({ data: 'x' })))).problem).toBe('bad_response')
    const silent = serve(() => new Promise<Response>(() => undefined))
    expect(await probe(silent, { timeoutMs: 50 })).toMatchObject({
      reachability: 'unreachable',
      problem: 'timeout',
    })
    expect((await probe('http://127.0.0.1:1')).problem).toBe('unreachable')
  })

  test('gives up on an answer that never ends', async () => {
    const endless = serve(
      () =>
        new Response(
          new ReadableStream({
            pull(controller) {
              controller.enqueue(new Uint8Array(1024 * 1024))
            },
          })
        )
    )
    expect((await probe(endless)).problem).toBe('bad_response')
  })

  test('says which rule refused the address', async () => {
    const result = await probeConnection({
      adapterId: 'openai-compatible',
      endpoint: 'https://a.example.com/v1',
      credential: 'certa',
      fetch: createPinnedFetch({ trusted: new Set(), lookup: async () => ['10.0.0.1'] }),
      connect: createPinnedConnect({ trusted: new Set() }),
    })
    expect(result).toMatchObject({ reachability: 'unreachable', problem: 'private_address' })
  })

  test('reads what speaches says of each model, and leaves out what it cannot serve', async () => {
    const endpoint = serve((request) =>
      new URL(request.url).pathname === '/v1/models'
        ? Response.json({
            data: [
              { id: 'whisper', task: 'automatic-speech-recognition', language: ['pt', 'en'] },
              {
                id: 'piper',
                task: 'text-to-speech',
                sample_rate: 22050,
                voices: [{ name: 'faber', language: 'pt' }],
              },
              { id: 'pyannote', task: 'speaker-diarization' },
            ],
          })
        : new Response(null, { status: 404 })
    )
    const { models } = await probe(endpoint, { adapterId: 'speaches' })
    expect(models).toMatchObject([
      { stage: 'stt', model: 'whisper', languages: ['pt', 'en'], sampleRateHz: null },
      { stage: 'tts', model: 'piper', voices: ['faber'], sampleRateHz: 22050 },
    ])
  })

  test('tells Ollama’s embedding models from the ones that answer', async () => {
    const endpoint = serve((request) =>
      new URL(request.url).pathname === '/api/tags'
        ? Response.json({
            models: [
              { name: 'llama3.1:8b', details: { families: ['llama'] } },
              { name: 'nomic:latest', details: { families: ['nomic-bert-moe'] } },
            ],
          })
        : new Response(null, { status: 404 })
    )
    const { models } = await probe(endpoint, { adapterId: 'ollama' })
    expect(models.map(({ stage, model }) => `${stage} ${model}`)).toEqual([
      'llm llama3.1:8b',
      'embeddings nomic',
    ])
  })
})

describe('probeConnection, what a service tells of its models', () => {
  const detailsOf = async (adapterId: string, body: unknown) => {
    const { models, problem } = await probe(
      serve(() => Response.json(body)),
      { adapterId }
    )
    expect(problem).toBeNull()
    return models
  }

  test('reads what OpenRouter says of a model, in the units a researcher compares', async () => {
    const [model] = await detailsOf('openai-compatible', {
      data: [
        {
          id: 'meta-llama/llama-3.1-8b-instruct',
          name: 'Meta: Llama 3.1 8B Instruct',
          context_length: 131072,
          pricing: { prompt: '0.00000002', completion: '0.00000004' },
          supported_parameters: ['temperature', 'top_p'],
          expiration_date: '2027-01-28',
        },
      ],
    })
    expect(model?.details).toEqual({
      name: 'Meta: Llama 3.1 8B Instruct',
      contextTokens: 131072,
      pricePerMillionTokens: { input: 0.02, output: 0.04 },
      acceptsTemperature: true,
      reasoning: 'never',
      reasoningEfforts: [],
      retiresOn: '2027-01-28',
    })
  })

  test('tells a model that always reasons from one that only can, and keeps the efforts we send', async () => {
    const reasoning = async (value: unknown) => {
      const [model] = await detailsOf('openai-compatible', {
        data: [{ id: 'm', supported_parameters: ['reasoning'], reasoning: value }],
      })
      return [model?.details?.reasoning, model?.details?.reasoningEfforts]
    }
    expect(
      await reasoning({ mandatory: true, supported_efforts: ['max', 'xhigh', 'high', 'low'] })
    ).toEqual(['always', ['low', 'high']])
    expect(await reasoning({ mandatory: false, default_enabled: true })).toEqual([
      'by_default',
      null,
    ])
    expect(await reasoning({ mandatory: false, default_enabled: false })).toEqual([
      'when_asked',
      null,
    ])
    expect(await reasoning({ mandatory: false })).toEqual(['optional', null])
    // Named only among the parameters: it can, and nothing more is known.
    expect(await reasoning(undefined)).toEqual(['optional', null])
  })

  test('a service that says nothing gives no details, instead of saying “no” to everything', async () => {
    const [model] = await detailsOf('openai-compatible', {
      data: [{ id: 'gpt', object: 'model', owned_by: 'openai' }],
    })
    expect(model).not.toHaveProperty('details')
  })

  test('an odd detail is unknown, and never costs the model or the list', async () => {
    const models = await detailsOf('openai-compatible', {
      data: [
        // OpenRouter's price for its routers: it depends on the model chosen each time.
        { id: 'router', context_length: 1000, pricing: { prompt: '-1', completion: '-1' } },
        {
          id: 'odd',
          name: '',
          context_length: 0,
          pricing: { prompt: 'free' },
          supported_parameters: 'all',
          expiration_date: 'soon',
        },
        { id: 'groq', context_window: 131072 },
        { id: 'unpriced', context_length: 1000, pricing: { prompt: null, completion: null } },
        { id: 'unlisted', context_length: 1000, supported_parameters: [] },
      ],
    })
    expect(models.map(({ model, details }) => [model, details])).toEqual([
      ['router', expect.objectContaining({ contextTokens: 1000, pricePerMillionTokens: null })],
      ['odd', undefined],
      ['groq', expect.objectContaining({ contextTokens: 131072, acceptsTemperature: null })],
      ['unpriced', expect.objectContaining({ pricePerMillionTokens: null })],
      ['unlisted', expect.objectContaining({ acceptsTemperature: null, reasoning: null })],
    ])
  })

  test('believes what Ollama says a model does over the name of its family', async () => {
    const models = await detailsOf('ollama', {
      models: [
        {
          name: 'qwen3-embedding:latest',
          details: { families: ['qwen3'], context_length: 32768 },
          capabilities: ['embedding'],
        },
        {
          name: 'qwen3:8b',
          details: { families: ['qwen3'], context_length: 40960 },
          capabilities: ['completion', 'tools', 'thinking'],
        },
        { name: 'flux', details: { families: ['flux'] }, capabilities: ['image'] },
      ],
    })
    expect(
      models.map(({ stage, model, details }) => [
        stage,
        model,
        details?.contextTokens,
        details?.reasoning,
      ])
    ).toEqual([
      ['embeddings', 'qwen3-embedding', 32768, null],
      ['llm', 'qwen3:8b', 40960, 'by_default'],
    ])
  })

  test('asks Ollama how each model that reasons can be told not to', async () => {
    const thinking: Record<string, unknown> = {
      'liga-desliga': { values: [true, false], default: true },
      'so-se-pedir': { values: [true, false], default: false },
      'gpt-oss': { values: ['low', 'medium', 'high'], default: 'medium' },
      niveis: { values: [false, 'low', 'high', 'max'], default: 'high' },
      'nao-raciocina': { values: [false] },
      estranho: { values: 'todos' },
    }
    const names = [...Object.keys(thinking), 'antigo', 'fora-do-ar']
    const asked: string[] = []
    const endpoint = serve(async (request) => {
      if (new URL(request.url).pathname === '/api/tags') {
        const capabilities = ['completion', 'thinking']
        const plain = { name: 'llama', capabilities: ['completion'] }
        return Response.json({ models: [...names.map((name) => ({ name, capabilities })), plain] })
      }
      const { model } = (await request.json()) as { model: string }
      asked.push(model)
      if (model === 'fora-do-ar') return new Response('sem resposta', { status: 500 })
      return Response.json({ thinking: thinking[model] })
    })
    const { models, problem } = await probe(endpoint, { adapterId: 'ollama' })
    expect(problem).toBeNull()
    const told = models.map(({ model, details }) => [
      model,
      details?.reasoning,
      details?.reasoningEfforts,
    ])
    expect(told).toEqual([
      ['liga-desliga', 'by_default', ['none', 'medium']],
      ['so-se-pedir', 'when_asked', ['none', 'medium']],
      ['gpt-oss', 'always', ['low', 'medium', 'high']],
      ['niveis', 'by_default', ['none', 'low', 'high']],
      ['nao-raciocina', 'never', []],
      ['estranho', 'by_default', null],
      ['antigo', 'by_default', null],
      ['fora-do-ar', 'by_default', null],
      ['llama', 'never', []],
    ])
    expect(asked.toSorted()).toEqual(names.toSorted())
  })
})

describe('modelByName', () => {
  const stagesOf = (endpoint: string, models: string[]) =>
    models.map((model) => modelByName(endpoint, model)?.stage)

  test('tells what each model of Groq and OpenAI does, or that a call cannot use it', () => {
    expect(
      stagesOf('https://api.groq.com/openai/v1', [
        'whisper-large-v3-turbo',
        'llama-3.1-8b-instant',
        'canopylabs/orpheus-arabic-saudi',
      ])
    ).toEqual(['stt', 'llm', undefined])
    expect(
      stagesOf('https://api.openai.com/v1', [
        'gpt-transcribe',
        'gpt-4o-mini-tts',
        'gpt-realtime-2.1-mini',
        'gpt-live-transcribe',
        'gpt-4o-transcribe-diarize',
        'text-embedding-3-small',
        'gpt-6-mini',
      ])
    ).toEqual(['stt', undefined, undefined, undefined, undefined, undefined, 'llm'])
  })

  test('a voice of any other server is a voice, and part of a word is not a word', () => {
    expect(
      stagesOf('https://voz.example/v1', ['tts-1', 'Kokoro-82M', 'olive-7b', 'lasr-chat', 'mistts'])
    ).toEqual(['tts', 'tts', 'llm', 'llm', 'llm'])
  })

  test('says which ones OpenAI is about to stop, and only there', () => {
    const endOf = (endpoint: string, model: string) => modelByName(endpoint, model)?.retiresOn
    expect(endOf('https://api.openai.com/v1', 'whisper-1')).toBe('2027-02-26')
    expect(endOf('https://api.openai.com/v1', 'gpt-4o-mini-transcribe-2025-12-15')).toBe(
      '2027-02-26'
    )
    expect(endOf('https://api.openai.com/v1', 'gpt-transcribe')).toBeNull()
    expect(endOf('https://voz.example/v1', 'whisper-1')).toBeNull()
  })
})

describe('probeConnection, OpenRouter', () => {
  /** Its list is open to anyone; only `/key` looks at the key. */
  const openRouter = (
    keyStatus: (request: Request) => number,
    { transcription = [], speech = [] }: { transcription?: unknown; speech?: unknown } = {}
  ) => {
    const asked: string[] = []
    const server = serve((request) => {
      const { pathname } = new URL(request.url)
      asked.push(`${pathname} ${request.headers.has('authorization') ? 'with key' : 'anonymous'}`)
      if (pathname === '/api/v1/models') return listing('m1')
      if (pathname === '/api/v1/audio/transcriptions/models') {
        return Response.json({ data: transcription })
      }
      if (pathname === '/api/v1/audio/speech/models') return Response.json({ data: speech })
      return Response.json({ data: { label: 'sk-or-segredo' } }, { status: keyStatus(request) })
    })
    const trusted = parseTrustedEndpoints(server)
    const pinned = createPinnedFetch({ trusted })
    const fetch: PinnedFetch = (input, init) =>
      pinned(String(input).replace('https://openrouter.ai', server), init)
    const ask = (credential?: string) =>
      probeConnection({
        adapterId: 'openai-compatible',
        endpoint: 'https://openrouter.ai/api/v1',
        credential,
        fetch,
        connect: createPinnedConnect({ trusted }),
      })
    return { ask, asked }
  }

  test('a wrong key is refused, although the list opens without one', async () => {
    const { ask, asked } = openRouter((request) => (isAuthorized(request) ? 200 : 401))
    expect(await ask('errada')).toEqual({
      reachability: 'reachable',
      problem: 'unauthorized',
      credentialProved: false,
      models: [],
      voices: null,
    })
    const good = await ask('certa')
    expect(good).toMatchObject({ problem: null, credentialProved: true, models: [{ model: 'm1' }] })
    expect(JSON.stringify(good)).not.toContain('segredo')
    expect(asked).not.toContain('/api/v1/models anonymous')
  })

  test('offers for the voice only what would be the same in every sentence', async () => {
    const run = (id: string, by: string[], ...voices: string[]) => ({
      id,
      name: `Nome de ${id}`,
      output_modalities: [
        { type: 'x', supported_parameters: voices.length ? { voice: { values: voices } } : {} },
      ],
      endpoints: by.map((provider_name) => ({ provider_name })),
    })
    const { ask } = openRouter(() => 200, {
      transcription: [
        run('elevenlabs/scribe-v3', ['ElevenLabs']),
        // One of three companies, at random, each time the student speaks.
        run('openai/whisper-large-v3-turbo', ['DeepInfra', 'Groq', 'Together']),
        { id: 'quem-roda-nao-diz' },
      ],
      speech: [
        run('microsoft/mai-voice', ['Azure', 'Azure'], 'pt-BR-Luana', 'en-US-Ethan'),
        run('fish-audio/s3', ['Fish Audio']),
        run('heygen/heygen-voice-1', ['HeyGen'], 'nadine'),
      ],
    })
    const { models, problem } = await ask('certa')
    expect(problem).toBeNull()
    expect(models.map(({ stage, model, voices }) => [stage, model, voices])).toEqual([
      ['llm', 'm1', null],
      ['stt', 'elevenlabs/scribe-v3', null],
      ['tts', 'microsoft/mai-voice', ['pt-BR-Luana', 'en-US-Ethan']],
    ])
    expect(models[1]?.details?.name).toBe('Nome de elevenlabs/scribe-v3')
  })

  test('a list that fails is a problem to see, and leaves the LLMs', async () => {
    const { ask } = openRouter(() => 200, { speech: 'chave certa' })
    const result = await ask('certa')
    expect(result).toMatchObject({ problem: 'bad_response', credentialProved: true })
    expect(result.models.map(({ model }) => model)).toEqual(['m1'])
    expect(JSON.stringify(result)).not.toContain('chave certa')
  })

  test('when it cannot say whether the key is good, the test does not say it either', async () => {
    const { ask } = openRouter(() => 500)
    expect(await ask('certa')).toMatchObject({
      problem: null,
      credentialProved: false,
      models: [{ model: 'm1' }],
    })
  })
})

describe('probeConnection, ElevenLabs', () => {
  type Part = 'live' | 'batch' | 'speech' | 'models' | 'voices'
  const VOICE = { voice_id: 'voz1', name: 'Ana' }
  const MODELS = [
    {
      model_id: 'eleven_flash_v2_5',
      name: 'Flash v2.5',
      can_do_text_to_speech: true,
      languages: [{ language_id: 'pt', name: 'Portuguese' }],
    },
    { model_id: 'eleven_v3', can_do_text_to_speech: true, languages: 'todas' },
    { model_id: 'eleven_sts_v2', can_do_text_to_speech: false },
  ]
  const refusal = (status: number, code: string) =>
    Response.json(
      { detail: { status: code, message: 'chave certa, texto do serviço' } },
      { status }
    )

  /**
   * As the real service does. Live, it opens for anyone and only then says whether the key is good,
   * with the same words for one that lacks the permission.
   */
  function serveElevenLabs({
    denied = [],
    answers = {},
  }: {
    denied?: Part[]
    answers?: Partial<Record<Exclude<Part, 'live'>, (request: Request) => Response>>
  } = {}) {
    const heard: string[] = []
    const spoken: unknown[] = []
    const recorded: unknown[] = []
    const good: Record<Exclude<Part, 'live'>, (request: Request) => Response> = {
      batch: () => refusal(400, 'missing_file'),
      speech: () => refusal(400, 'empty_text'),
      models: () => Response.json(MODELS),
      voices: () => Response.json({ voices: [VOICE], has_more: false, next_page_token: null }),
      ...answers,
    }
    const server = Bun.serve<{ isGood: boolean }>({
      port: 0,
      hostname: '127.0.0.1',
      fetch: async (request, self) => {
        const { pathname } = new URL(request.url)
        const isKeyGood = request.headers.get('xi-api-key') === 'certa'
        if (pathname === '/v1/speech-to-text/realtime') {
          const isGood = isKeyGood && !denied.includes('live')
          return self.upgrade(request, { data: { isGood } }) ? undefined : new Response('<html>')
        }
        if (!isKeyGood) return refusal(401, 'invalid_api_key')
        const part = pathname.startsWith('/v1/text-to-speech/')
          ? 'speech'
          : pathname === '/v1/speech-to-text'
            ? 'batch'
            : pathname === '/v1/models'
              ? 'models'
              : 'voices'
        if (denied.includes(part)) return refusal(401, 'missing_permissions')
        if (part === 'speech') spoken.push(((await request.json()) as { text: string }).text)
        if (part === 'batch') recorded.push((await request.formData()).get('file'))
        return good[part](request)
      },
      websocket: {
        open: (socket) => {
          if (socket.data.isGood) {
            socket.send(JSON.stringify({ message_type: 'session_started', session_id: 's' }))
            return
          }
          socket.send(JSON.stringify({ message_type: 'auth_error', error: 'chave errada' }))
          socket.close()
        },
        message: (_socket, data) => void heard.push(String(data)),
      },
    })
    servers.push(server)
    const endpoint = `http://127.0.0.1:${server.port}`
    const ask = (credential = 'certa') => probe(endpoint, { adapterId: 'elevenlabs', credential })
    return { ask, heard, recorded, spoken }
  }
  const stagesOf = ({ models }: Awaited<ReturnType<typeof probe>>) => [
    ...new Set(models.map(({ stage }) => stage)),
  ]

  test('lists what the key can use without a second of audio or a letter of text', async () => {
    const { ask, heard, recorded, spoken } = serveElevenLabs()
    const result = await ask()
    expect(result).toMatchObject({
      reachability: 'reachable',
      problem: null,
      credentialProved: true,
      voices: [{ id: 'voz1', name: 'Ana', languages: null }],
    })
    const heardBy = result.models.filter(({ stage }) => stage === 'stt')
    expect(heardBy.map(({ modes }) => modes)).toEqual([
      ['streaming'],
      ['streaming'],
      ['batch'],
      ['batch'],
    ])
    // A detail in an unknown shape is unknown: it does not cost the model.
    expect(
      result.models.flatMap(({ stage, model, languages }) =>
        stage === 'tts' ? [[model, languages]] : []
      )
    ).toEqual([
      ['eleven_flash_v2_5', ['pt']],
      ['eleven_v3', null],
    ])
    expect(heard).toEqual([])
    expect(recorded).toEqual([null])
    expect(spoken).toEqual([''])
  })

  test.each<{ denied: Part[]; stages: ('stt' | 'tts')[]; voices: number }>([
    { denied: ['live', 'batch'], stages: ['tts'], voices: 1 },
    { denied: ['speech'], stages: ['stt'], voices: 0 },
    { denied: ['voices'], stages: ['stt', 'tts'], voices: 0 },
    { denied: ['speech', 'models', 'voices'], stages: ['stt'], voices: 0 },
  ])('a key that lacks $denied is good for the rest', async ({ denied, stages, voices }) => {
    const result = await serveElevenLabs({ denied }).ask()
    expect(result).toMatchObject({ problem: null, credentialProved: true })
    expect(stagesOf(result)).toEqual(stages)
    expect(result.voices).toHaveLength(voices)
  })

  test.each<{ denied: Part; left: 'batch' | 'streaming' }>([
    { denied: 'live', left: 'batch' },
    { denied: 'batch', left: 'streaming' },
  ])(
    'without $denied, the other way of transcribing is still offered',
    async ({ denied, left }) => {
      const { models } = await serveElevenLabs({ denied: [denied] }).ask()
      const modes = models.flatMap(({ stage, modes }) => (stage === 'stt' ? modes : []))
      expect(modes).toEqual([left, left])
    }
  )

  test('a wrong key and one that may do nothing are both refused', async () => {
    const refused = { problem: 'unauthorized', credentialProved: false, models: [], voices: null }
    expect(await serveElevenLabs().ask('errada')).toMatchObject(refused)
    const useless = serveElevenLabs({ denied: ['live', 'batch', 'speech', 'models', 'voices'] })
    expect(await useless.ask()).toMatchObject(refused)
  })

  test('a list that fails is a problem to see, and does not hide the rest', async () => {
    const { ask } = serveElevenLabs({
      answers: { voices: () => new Response('chave certa', { status: 500 }) },
    })
    const result = await ask()
    expect(result).toMatchObject({ problem: 'bad_status', credentialProved: true, voices: [] })
    expect(stagesOf(result)).toEqual(['stt', 'tts'])
    expect(JSON.stringify(result)).not.toContain('chave certa')
  })

  test('voices are read page by page, and a list without an end is left', async () => {
    let pages = 0
    const { ask } = serveElevenLabs({
      answers: {
        voices: (request) => {
          pages += 1
          const from = Number(new URL(request.url).searchParams.get('next_page_token') ?? 0)
          return Response.json({
            // The default voices come again in every page.
            voices: [VOICE, { voice_id: `p${from}`, labels: { accent: 'brazilian', age: 3 } }],
            has_more: true,
            next_page_token: String(from + 1),
          })
        },
      },
    })
    const { voices } = await ask()
    expect(voices?.map(({ id }) => id)).toEqual(['voz1', 'p0', 'p1', 'p2', 'p3', 'p4'])
    expect(voices?.[1]).toMatchObject({ name: 'p0', accent: 'brazilian', age: null })
    expect(pages).toBe(5)
  })

  test('a service of another kind is told from none', async () => {
    const problemAt = async (address: string) => {
      const { reachability, problem, models } = await probe(address, {
        adapterId: 'elevenlabs',
        credential: 'certa',
      })
      return [reachability, problem, models.length]
    }
    expect(await problemAt(serve(() => listing('m1')))).toEqual(['reachable', 'bad_response', 0])
    expect(await problemAt('http://127.0.0.1:9')).toEqual(['unreachable', 'unreachable', 0])
  })
})
