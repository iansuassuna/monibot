import { afterEach, describe, expect, test } from 'bun:test'
import { createPinnedFetch, parseTrustedEndpoints } from '@monibot/outbound'
import { probeConnection } from './connection-probe'

const servers: Bun.Server<undefined>[] = []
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
