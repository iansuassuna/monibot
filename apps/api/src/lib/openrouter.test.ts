import { afterEach, describe, expect, test } from 'bun:test'
import { listProviders } from './openrouter'

const servers: Bun.Server<undefined>[] = []
const paths: string[] = []
const serve = (answer: () => Response) => {
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: (request) => {
      paths.push(new URL(request.url).pathname)
      return answer()
    },
  })
  servers.push(server)
  return {
    endpoint: `http://127.0.0.1:${server.port}/api/v1`,
    fetch: (input: string | URL | Request, init?: RequestInit) => fetch(input, init),
  }
}
afterEach(() => {
  paths.length = 0
  for (const server of servers.splice(0)) server.stop(true)
})

const listed = (...endpoints: object[]) => serve(() => Response.json({ data: { endpoints } }))
const DEEPINFRA = {
  tag: 'deepinfra/fp8',
  provider_name: 'DeepInfra',
  quantization: 'fp8',
  context_length: 131_072,
  pricing: { prompt: '0.00000002', completion: '0.00000004' },
  supported_parameters: ['temperature', 'top_p'],
}

describe('listProviders', () => {
  test('reads what tells two providers of one model apart', async () => {
    expect(await listProviders(listed(DEEPINFRA), 'meta-llama/llama-3.1-8b-instruct')).toEqual([
      {
        id: 'deepinfra/fp8',
        name: 'DeepInfra',
        quantization: 'fp8',
        contextTokens: 131_072,
        pricePerMillionTokens: { input: 0.02, output: 0.04 },
        acceptsTemperature: true,
      },
    ])
    expect(paths).toEqual(['/api/v1/models/meta-llama/llama-3.1-8b-instruct/endpoints'])
  })

  test('what it does not say, or says in another way, is unknown and costs no provider', async () => {
    const [groq] =
      (await listProviders(
        listed({
          ...DEEPINFRA,
          tag: 'groq',
          quantization: 'unknown',
          context_length: '131072',
          pricing: { prompt: '-1' },
          supported_parameters: [],
        }),
        'a/b'
      )) ?? []
    expect(groq).toMatchObject({
      id: 'groq',
      quantization: null,
      contextTokens: null,
      pricePerMillionTokens: null,
      acceptsTemperature: null,
    })
  })

  test('one name is one choice, and one that cannot be asked for is none', async () => {
    const providers = await listProviders(
      listed(DEEPINFRA, DEEPINFRA, { ...DEEPINFRA, tag: 'sem nome' }),
      'a/b'
    )
    expect(providers?.map(({ id }) => id)).toEqual(['deepinfra/fp8'])
  })

  test('a model’s name never becomes another address of the service', async () => {
    const service = listed(DEEPINFRA)
    expect(await listProviders(service, '../../key')).toBeUndefined()
    expect(await listProviders(service, 'a/../../key')).toBeUndefined()
    expect(paths).toEqual([])
    await listProviders(service, 'a/b?x=1#y')
    expect(paths).toEqual(['/api/v1/models/a/b%3Fx%3D1%23y/endpoints'])
  })

  test('tells an unknown model from a service that fails', async () => {
    expect(
      await listProviders(
        serve(() => new Response('', { status: 404 })),
        'a/b'
      )
    ).toBeUndefined()
    expect(
      listProviders(
        serve(() => new Response('', { status: 500 })),
        'a/b'
      )
    ).rejects.toThrow('500')
  })
})
