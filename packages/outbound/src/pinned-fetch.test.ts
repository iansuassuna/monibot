import { afterEach, describe, expect, test } from 'bun:test'
import { EndpointRefusedError, parseTrustedEndpoints } from './endpoint-policy'
import { createPinnedFetch } from './pinned-fetch'

const servers: Bun.Server<undefined>[] = []
const serve = (fetch: (request: Request) => Response | Promise<Response>) => {
  const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch })
  servers.push(server)
  return server
}
afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true)
})

const trusting = (origin: string, address = '127.0.0.1') =>
  createPinnedFetch({ trusted: parseTrustedEndpoints(origin), lookup: async () => [address] })

const reasonOf = (request: Promise<Response>) =>
  request.then(
    () => 'answered',
    (error: unknown) => (error instanceof EndpointRefusedError ? error.reason : error)
  )

describe('createPinnedFetch', () => {
  test('connects to the checked address and still says which host it wants', async () => {
    const server = serve(async (request) =>
      Response.json({
        host: request.headers.get('host'),
        key: request.headers.get('authorization'),
        path: new URL(request.url).pathname,
        body: await request.text(),
      })
    )
    const origin = `http://modelo.interno:${server.port}`
    const response = await trusting(origin)(`${origin}/v1/chat`, {
      method: 'POST',
      headers: { authorization: 'Bearer k' },
      body: 'oi',
    })
    expect(await response.json()).toEqual({
      host: `modelo.interno:${server.port}`,
      key: 'Bearer k',
      path: '/v1/chat',
      body: 'oi',
    })
  })

  test('takes a Request object, as an SDK may send one', async () => {
    const server = serve(
      async (request) => new Response(`${request.method} ${await request.text()}`)
    )
    const origin = `http://modelo.interno:${server.port}`
    const request = new Request(`${origin}/v1`, { method: 'POST', body: 'oi' })
    expect(await (await trusting(origin)(request)).text()).toBe('POST oi')
  })

  test('nothing is sent when the address is refused', async () => {
    let requests = 0
    const server = serve(() => {
      requests += 1
      return new Response()
    })
    const pinned = createPinnedFetch({ trusted: new Set(), lookup: async () => ['127.0.0.1'] })
    expect(await reasonOf(pinned(`https://a.example.com:${server.port}/`))).toBe('private_address')
    expect(await reasonOf(pinned(`http://127.0.0.1:${server.port}/`))).toBe('https_required')
    expect(requests).toBe(0)
  })

  test('a redirect is refused, even to the same service', async () => {
    let followed = 0
    const target = serve(() => {
      followed += 1
      return new Response()
    })
    const server = serve(() => Response.redirect(`http://127.0.0.1:${target.port}/`, 307))
    const origin = `http://modelo.interno:${server.port}`
    expect(await reasonOf(trusting(origin)(`${origin}/v1`, { redirect: 'follow' }))).toBe(
      'redirected'
    )
    expect(followed).toBe(0)
  })

  test('the name is looked up for every request: an answer is not trusted later', async () => {
    const server = serve(() => new Response())
    const origin = `http://modelo.interno:${server.port}`
    const answers = ['127.0.0.1', '169.254.169.254']
    const pinned = createPinnedFetch({
      trusted: parseTrustedEndpoints(origin),
      lookup: async () => answers.splice(0, 1),
    })
    expect(await reasonOf(pinned(origin))).toBe('answered')
    expect(await reasonOf(pinned(origin))).toBe('private_address')
  })

  test('gives up when the caller does, also while the name is looked up', async () => {
    const pinned = createPinnedFetch({
      trusted: new Set(),
      lookup: () => new Promise(() => undefined),
    })
    const request = pinned('https://a.example.com', { signal: AbortSignal.timeout(20) })
    expect(await reasonOf(request)).toMatchObject({ name: 'TimeoutError' })
  })
})
