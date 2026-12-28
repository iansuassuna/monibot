import { afterEach, describe, expect, test } from 'bun:test'
import { EndpointRefusedError, parseTrustedEndpoints } from './endpoint-policy'
import { createPinnedConnect, type PinnedConnect, SocketFailedError } from './pinned-socket'

const servers: { stop: (now: boolean) => unknown }[] = []
afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true)
})

/** Says who connected, repeats what it hears and leaves at "tchau". */
function serve() {
  let connections = 0
  const server = Bun.serve<Record<string, string | null>>({
    port: 0,
    hostname: '127.0.0.1',
    fetch(request, self) {
      connections += 1
      const { pathname, search } = new URL(request.url)
      if (pathname === '/desvio') return Response.redirect('http://127.0.0.1:1/', 307)
      if (pathname === '/pagina') return new Response('oi')
      const { headers } = request
      const data = { host: headers.get('host'), key: headers.get('xi-api-key'), search }
      return self.upgrade(request, { data }) ? undefined : new Response(null, { status: 400 })
    },
    websocket: {
      open: (socket) => void socket.send(JSON.stringify(socket.data)),
      message: (socket, text) => {
        if (text === 'tchau') socket.close()
        else socket.send(text)
      },
    },
  })
  servers.push(server)
  return { origin: `http://voz.interna:${server.port}`, connections: () => connections }
}

const trusting = (origin: string) =>
  createPinnedConnect({ trusted: parseTrustedEndpoints(origin), lookup: async () => ['127.0.0.1'] })
const ignore = { onMessage: () => undefined, onClose: () => undefined }
const reasonOf = (connect: PinnedConnect, url: string, signal = AbortSignal.timeout(2000)) =>
  connect(url, { ...ignore, signal }).then(
    () => 'open',
    (error: unknown) => {
      if (error instanceof EndpointRefusedError) return error.reason
      return error instanceof SocketFailedError ? error.code : (error as Error).name
    }
  )

describe('createPinnedConnect', () => {
  test('connects to the checked address, says which host it wants and hears the end', async () => {
    const { origin } = serve()
    const heard: string[] = []
    const closed = Promise.withResolvers<void>()
    const socket = await trusting(origin)(`${origin}/ao-vivo?idioma=pt`, {
      headers: { 'xi-api-key': 'chave' },
      signal: AbortSignal.timeout(2000),
      onMessage: (text) => heard.push(text),
      onClose: closed.resolve,
    })
    socket.send('oi')
    socket.send('tchau')
    await closed.promise
    expect(heard).toEqual([
      JSON.stringify({ host: new URL(origin).host, key: 'chave', search: '?idioma=pt' }),
      'oi',
    ])
  })

  test('nothing is sent when the address is refused', async () => {
    const { origin, connections } = serve()
    const { port } = new URL(origin)
    const connect = createPinnedConnect({ trusted: new Set(), lookup: async () => ['127.0.0.1'] })
    expect(await reasonOf(connect, `https://a.example.com:${port}/`)).toBe('private_address')
    expect(await reasonOf(connect, origin)).toBe('https_required')
    expect(connections()).toBe(0)
  })

  test('tells a redirect or a page from a service that is not there', async () => {
    const { origin } = serve()
    expect(await reasonOf(trusting(origin), `${origin}/desvio`)).toBe('NOT_A_SOCKET')
    expect(await reasonOf(trusting(origin), `${origin}/pagina`)).toBe('NOT_A_SOCKET')
    expect(await reasonOf(trusting('http://voz.interna:9'), 'http://voz.interna:9')).toBe(
      'UNREACHABLE'
    )
  })

  test('the signal ends it while it opens and after', async () => {
    const never = createPinnedConnect({ trusted: new Set(), lookup: () => new Promise(() => {}) })
    expect(await reasonOf(never, 'https://a.example.com', AbortSignal.timeout(20))).toBe(
      'TimeoutError'
    )
    const { origin } = serve()
    const abort = new AbortController()
    const closed = Promise.withResolvers<void>()
    await trusting(origin)(origin, { ...ignore, signal: abort.signal, onClose: closed.resolve })
    abort.abort()
    await closed.promise
  })
})
