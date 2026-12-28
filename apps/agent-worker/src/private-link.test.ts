import { describe, expect, test } from 'bun:test'
import { ExposedLinkError, privateLink } from './private-link'

const at = (address: string) => async () => [address]

describe('privateLink', () => {
  test('credentials never cross the internet without TLS', async () => {
    const exposed = privateLink('http://api.example.com', at('93.184.216.34'))
    await expect(exposed).rejects.toBeInstanceOf(ExposedLinkError)
  })

  test('the private networks of Compose and Railway are accepted', async () => {
    for (const address of ['10.89.0.4', '127.0.0.1', 'fd12::7']) {
      expect(await privateLink('http://api:3001', at(address))).toBeFunction()
    }
  })

  test('it connects to the address it checked, even if the name changes later', async () => {
    const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => new Response('api') })
    const answers = [['127.0.0.1'], ['93.184.216.34']]
    const send = await privateLink(
      `http://api.test:${server.port}`,
      async () => answers.shift() ?? []
    )
    expect(await (await send(`http://api.test:${server.port}/`)).text()).toBe('api')
    await server.stop(true)
  })
})
