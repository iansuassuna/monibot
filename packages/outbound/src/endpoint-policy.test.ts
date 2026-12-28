import { describe, expect, test } from 'bun:test'
import {
  checkEndpoint,
  EndpointRefusedError,
  type Lookup,
  parseTrustedEndpoints,
  resolveEndpoint,
} from './endpoint-policy'

const TRUSTED = parseTrustedEndpoints('http://ollama:11434, http://10.0.0.5:8000')

const refusal = async (run: () => unknown) => {
  try {
    await run()
  } catch (error) {
    if (error instanceof EndpointRefusedError) return error.reason
    throw error
  }
  return 'allowed'
}

const answering =
  (...addresses: string[]): Lookup =>
  async () =>
    addresses

const resolving = (url: string, lookup: Lookup, trusted = TRUSTED) =>
  refusal(() => resolveEndpoint(new URL(url), trusted, lookup))

describe('parseTrustedEndpoints', () => {
  test('trusts nothing by default', () => {
    expect(parseTrustedEndpoints(undefined).size).toBe(0)
    expect(parseTrustedEndpoints(' ').size).toBe(0)
  })

  test('refuses an entry that says more, or less, than one server', () => {
    for (const value of [
      'ollama:11434',
      '10.0.0.0/8',
      'http://*.interno',
      'http://a/v1',
      'ftp://a',
    ]) {
      expect(() => parseTrustedEndpoints(value)).toThrow('TRUSTED_ENDPOINTS')
    }
  })
})

describe('checkEndpoint', () => {
  test('an address outside the list must be HTTPS', async () => {
    expect(await refusal(() => checkEndpoint('http://api.example.com/v1', TRUSTED))).toBe(
      'https_required'
    )
    expect(checkEndpoint('https://api.example.com/v1', TRUSTED).location).toBe('external')
  })

  test('trust is of one port and one scheme, not of the machine', async () => {
    expect(checkEndpoint('http://ollama:11434/v1', TRUSTED).location).toBe('installation')
    for (const url of ['http://ollama:5432', 'http://ollama', 'http://10.0.0.6:8000']) {
      expect(await refusal(() => checkEndpoint(url, TRUSTED))).toBe('https_required')
    }
  })

  test('refuses what can carry a secret, and what is not a web address', async () => {
    for (const url of ['https://user:key@a.com', 'https://a.com/?key=1', 'https://a.com/#k', 'x']) {
      expect(await refusal(() => checkEndpoint(url, TRUSTED))).toBe('invalid')
    }
    expect(await refusal(() => checkEndpoint('file:///etc/passwd', TRUSTED))).toBe('invalid')
  })
})

describe('resolveEndpoint', () => {
  test('a public name that points inside is refused', async () => {
    for (const inside of [
      '127.0.0.1',
      '10.1.2.3',
      '172.20.0.1',
      '192.168.0.10',
      '100.64.0.1',
      '169.254.169.254',
      '0.0.0.0',
      '224.0.0.1',
      '::1',
      '::',
      'fd12::1',
      'fe80::1',
      '::ffff:10.0.0.1',
      '::ffff:7f00:1',
      '64:ff9b::a00:1',
      '2002:a00:1::',
    ]) {
      expect([inside, await resolving('https://a.example.com', answering(inside))]).toEqual([
        inside,
        'private_address',
      ])
    }
  })

  test('one private address among public ones is enough to refuse', async () => {
    const mixed = answering('93.184.216.34', '10.0.0.1')
    expect(await resolving('https://a.example.com', mixed)).toBe('private_address')
  })

  test('an address written in another notation gets the same answer', async () => {
    const never: Lookup = async () => {
      throw new Error('An address needs no lookup')
    }
    for (const host of ['2130706433', '0x7f.1', '127.1', '[::1]', '[::ffff:10.0.0.1]']) {
      expect(await resolving(`https://${host}/`, never)).toBe('private_address')
    }
  })

  test('gives the address that was checked, public or trusted', async () => {
    const url = new URL('https://a.example.com/v1')
    const found = await resolveEndpoint(url, TRUSTED, answering('2606:4700::1111', '93.184.216.34'))
    expect(found).toEqual({ address: '93.184.216.34', location: 'external' })
    expect(
      await resolveEndpoint(new URL('http://ollama:11434/v1'), TRUSTED, answering('10.89.0.4'))
    ).toEqual({ address: '10.89.0.4', location: 'installation' })
  })

  test('not even a trusted name may lead to a cloud metadata service', async () => {
    for (const metadata of ['169.254.169.254', 'fd00:ec2::254', '::ffff:169.254.169.254']) {
      expect(await resolving('http://ollama:11434', answering(metadata))).toBe('private_address')
    }
  })

  test('a name that does not resolve is told apart from a refused one', async () => {
    const failing: Lookup = async () => {
      throw new Error('ENOTFOUND')
    }
    expect(await resolving('https://nada.example.com', failing)).toBe('not_found')
    expect(await resolving('https://nada.example.com', answering())).toBe('not_found')
  })
})
