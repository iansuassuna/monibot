import { afterEach, describe, expect, test } from 'bun:test'
import { startElementCallHost } from './widget-host'

let server: ReturnType<typeof Bun.serve> | undefined

afterEach(async () => {
  await server?.stop(true)
  server = undefined
})

/** Stops a host while it waits for its first sync; returns what is left of it. */
async function stopWhileSyncing(encrypted: boolean) {
  const controller = new AbortController()
  const requests: string[] = []
  let syncing = 0
  server = Bun.serve({
    port: 0,
    async fetch(request) {
      const { pathname } = new URL(request.url)
      requests.push(pathname)
      if (pathname.endsWith('/versions')) return Response.json({ versions: ['v1.11'] })
      if (pathname.includes('/pushrules/')) return Response.json({ global: {} })
      if (pathname.endsWith('/filter')) return Response.json({ filter_id: '1' })
      if (!pathname.endsWith('/sync')) return Response.json({}, { status: 404 })
      syncing++
      controller.abort()
      // Never answered, like a homeserver that is down: only the client can give up.
      await new Promise((resolve) => request.signal.addEventListener('abort', resolve))
      syncing--
      return Response.json({})
    },
  })
  const iframe = { src: '' }
  const stop = await startElementCallHost(
    iframe as HTMLIFrameElement,
    {
      homeserverUrl: server.url.origin,
      elementCallUrl: 'http://element-call.test',
      userId: '@aluno:localhost',
      deviceId: 'ALUNO',
      accessToken: 'token-de-teste',
      roomId: '!sessao:localhost',
      callPassword: 'senha-de-teste',
    },
    { onHangup: () => undefined },
    controller.signal,
    { encrypted }
  )
  stop()
  await Bun.sleep(100)
  const atStop = requests.length
  await Bun.sleep(300)
  return { iframe, syncing, later: requests.slice(atStop) }
}

describe('startElementCallHost stopped while starting', () => {
  test.each([false, true])('leaves nothing running (encrypted: %p)', async (encrypted) => {
    const { iframe, syncing, later } = await stopWhileSyncing(encrypted)
    expect({ src: iframe.src, syncing, later }).toEqual({ src: '', syncing: 0, later: [] })
  })
})
