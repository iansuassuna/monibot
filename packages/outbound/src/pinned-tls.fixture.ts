import { join } from 'node:path'
import { parseTrustedEndpoints } from './endpoint-policy'
import { createPinnedFetch } from './pinned-fetch'
import { createPinnedConnect } from './pinned-socket'

/** Run by `pinned-tls.test.ts`: serves TLS here and says how each client gets on with the name. */
const folder = process.env.TLS_FOLDER ?? ''
const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  tls: { key: Bun.file(join(folder, 'key.pem')), cert: Bun.file(join(folder, 'cert.pem')) },
  fetch: (request, self) => (self.upgrade(request) ? undefined : new Response('oi')),
  websocket: { message: () => undefined },
})

const origin = `https://${process.argv[2]}:${server.port}`
const policy = { trusted: parseTrustedEndpoints(origin), lookup: async () => ['127.0.0.1'] }
const signal = AbortSignal.timeout(4000)
const outcome = (attempt: Promise<unknown>) =>
  attempt.then(
    () => 'open',
    (error: unknown) => (error as { code?: string }).code ?? String(error)
  )

const ignore = { onMessage: () => undefined, onClose: () => undefined }
const result = {
  fetch: await outcome(createPinnedFetch(policy)(origin, { signal })),
  socket: await outcome(createPinnedConnect(policy)(origin, { ...ignore, signal })),
}
process.stdout.write(JSON.stringify(result))
process.exit(0)
