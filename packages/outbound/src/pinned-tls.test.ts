import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const NAME = 'voz.example.com'
let folder: string

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'pinned-tls-'))
  await Bun.$`openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=${NAME} -addext ${`subjectAltName=DNS:${NAME}`} -keyout key.pem -out cert.pem`
    .cwd(folder)
    .quiet()
})
afterAll(() => rm(folder, { recursive: true, force: true }))

/** In a process of its own: the certificates it trusts are read once, when it starts. */
async function connectTo(name: string) {
  const child = Bun.spawn(
    [process.execPath, join(import.meta.dir, 'pinned-tls.fixture.ts'), name],
    {
      env: { ...process.env, NODE_EXTRA_CA_CERTS: join(folder, 'cert.pem'), TLS_FOLDER: folder },
      stdout: 'pipe',
    }
  )
  return JSON.parse(await new Response(child.stdout).text())
}

describe('the certificate of a pinned connection', () => {
  // Bun 1.4.3 refused every WebSocket here: it checked the certificate against the address.
  test('is accepted for the name asked for, though the connection goes to an address', async () => {
    expect(await connectTo(NAME)).toEqual({ fetch: 'open', socket: 'open' })
  })

  test('is refused for any other name', async () => {
    expect(await connectTo('outra.example.com')).toEqual({
      fetch: 'ERR_TLS_CERT_ALTNAME_INVALID',
      socket: 'TLS',
    })
  })
})
