import { afterEach, describe, expect, test } from 'bun:test'
import {
  createPinnedConnect,
  createPinnedFetch,
  type PinnedFetch,
  parseTrustedEndpoints,
} from '@monibot/outbound'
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
})

describe('probeConnection, OpenRouter', () => {
  /** Its list is open to anyone; only `/key` looks at the key. */
  const openRouter = (keyStatus: (request: Request) => number) => {
    const asked: string[] = []
    const server = serve((request) => {
      const { pathname } = new URL(request.url)
      asked.push(`${pathname} ${request.headers.has('authorization') ? 'with key' : 'anonymous'}`)
      if (pathname === '/api/v1/models') return listing('m1')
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
    })
    const good = await ask('certa')
    expect(good).toMatchObject({ problem: null, credentialProved: true, models: [{ model: 'm1' }] })
    expect(JSON.stringify(good)).not.toContain('segredo')
    expect(asked).not.toContain('/api/v1/models anonymous')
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
  /** As the real service does: opens for anyone, and only then says whether the key is good. */
  function serveLive() {
    const heard: string[] = []
    const server = Bun.serve<{ key: string | null }>({
      port: 0,
      hostname: '127.0.0.1',
      fetch: (request, self) =>
        self.upgrade(request, { data: { key: request.headers.get('xi-api-key') } })
          ? undefined
          : new Response('<html>'),
      websocket: {
        open: (socket) => {
          if (socket.data.key === 'certa') {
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
    return { endpoint: `http://127.0.0.1:${server.port}`, heard }
  }

  test('the credential is proved without any audio, and the models are live only', async () => {
    const { endpoint, heard } = serveLive()
    const result = await probe(endpoint, { adapterId: 'elevenlabs', credential: 'certa' })
    expect(result).toMatchObject({
      reachability: 'reachable',
      problem: null,
      credentialProved: true,
    })
    expect(result.models.map(({ stage, modes }) => [stage, modes])).toEqual([
      ['stt', ['streaming']],
      ['stt', ['streaming']],
    ])
    expect(heard).toEqual([])
  })

  test('a wrong key is told from a service of another kind and from none', async () => {
    const { endpoint } = serveLive()
    const problemAt = async (address: string) => {
      const { reachability, problem, models } = await probe(address, {
        adapterId: 'elevenlabs',
        credential: 'errada',
      })
      return [reachability, problem, models.length]
    }
    expect(await problemAt(endpoint)).toEqual(['reachable', 'unauthorized', 0])
    expect(await problemAt(serve(() => listing('m1')))).toEqual(['reachable', 'bad_response', 0])
    expect(await problemAt('http://127.0.0.1:9')).toEqual(['unreachable', 'unreachable', 0])
  })
})
