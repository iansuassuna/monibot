import { lookup as dnsLookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'

export type EndpointRefusal =
  /** Not a plain web address, or one that carries a credential, a query or a fragment. */
  | 'invalid'
  /** Only the trusted endpoints may be reached without TLS. */
  | 'https_required'
  /** Inside a private network, and not a trusted endpoint. */
  | 'private_address'
  /** The name does not resolve. */
  | 'not_found'
  /** The service answered with a redirect, which could lead anywhere. */
  | 'redirected'

/** A request the policy did not let out. Its message names no address: it may reach the logs. */
export class EndpointRefusedError extends Error {
  constructor(readonly reason: EndpointRefusal) {
    super(`Outbound request refused: ${reason}`)
    this.name = 'EndpointRefusedError'
  }
}

/** Origins (`scheme://host:port`) that may be private and without TLS. */
export type TrustedEndpoints = ReadonlySet<string>

/**
 * Reads `TRUSTED_ENDPOINTS`, origins separated by commas. Each is one port of one host: no ranges
 * or wildcards, so that trusting a model server never opens the database beside it.
 */
export function parseTrustedEndpoints(value: string | undefined): TrustedEndpoints {
  const entries = (value ?? '').split(',').map((entry) => entry.trim())
  return new Set(
    entries.filter(Boolean).map((entry) => {
      const url = URL.canParse(entry) ? new URL(entry) : undefined
      const isWeb = url?.protocol === 'http:' || url?.protocol === 'https:'
      if (!url || !isWeb || entry.includes('*') || entry.replace(/\/$/, '') !== url.origin) {
        throw new Error('TRUSTED_ENDPOINTS must list origins such as http://ollama:11434')
      }
      return url.origin
    })
  )
}

/** `external`: what is sent there leaves the installation. */
export type EndpointLocation = 'installation' | 'external'

/** What can be told from the address alone, before looking its name up. */
export function checkEndpoint(
  endpoint: string,
  trusted: TrustedEndpoints
): { url: URL; location: EndpointLocation } {
  const url = URL.canParse(endpoint) ? new URL(endpoint) : undefined
  if (
    !url ||
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new EndpointRefusedError('invalid')
  }
  if (trusted.has(url.origin)) return { url, location: 'installation' }
  if (url.protocol !== 'https:') throw new EndpointRefusedError('https_required')
  return { url, location: 'external' }
}

function blockList(...subnets: [address: string, prefix: number][]): BlockList {
  const list = new BlockList()
  for (const [address, prefix] of subnets) {
    list.addSubnet(address, prefix, isIP(address) === 6 ? 'ipv6' : 'ipv4')
  }
  return list
}

/** IPv4 that is not one machine on the internet (IANA's special-purpose registry). */
const SPECIAL_IPV4 = blockList(
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4]
)
const GLOBAL_IPV6 = blockList(['2000::', 3])
/** Inside the global range: protocol assignments, documentation, and 6to4, which wraps an IPv4. */
const SPECIAL_IPV6 = blockList(['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20])
/** Where clouds serve the machine's own credentials. */
const METADATA_IPV4 = blockList(['169.254.0.0', 16], ['100.100.100.200', 32])
const METADATA_IPV6 = blockList(['fe80::', 10], ['fd00:ec2::254', 128])

/** `::ffff:a.b.c.d` reaches the same machine as `a.b.c.d`. */
function unmapped(address: string): string {
  if (isIP(address) !== 6) return address
  const { hostname } = new URL(`http://[${address}]`)
  const [, high, low] = /^\[::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})\]$/.exec(hostname) ?? []
  if (high === undefined || low === undefined) return address
  const bits = [Number.parseInt(high, 16), Number.parseInt(low, 16)]
  return bits.flatMap((part) => [part >> 8, part & 0xff]).join('.')
}

/** Whether an address is one machine on the internet, and not inside some network. */
export function isPublic(address: string): boolean {
  if (isIP(address) === 4) return !SPECIAL_IPV4.check(address, 'ipv4')
  return GLOBAL_IPV6.check(address, 'ipv6') && !SPECIAL_IPV6.check(address, 'ipv6')
}

const isMetadata = (address: string) =>
  isIP(address) === 4 ? METADATA_IPV4.check(address, 'ipv4') : METADATA_IPV6.check(address, 'ipv6')

export type Lookup = (hostname: string) => Promise<string[]>

const systemLookup: Lookup = async (hostname) =>
  (await dnsLookup(hostname, { all: true })).map(({ address }) => address)

/**
 * The address to connect to. The connection must use it as it is: looking the name up again could
 * give another one.
 */
export async function resolveEndpoint(
  endpoint: URL,
  trusted: TrustedEndpoints,
  lookup: Lookup = systemLookup
): Promise<{ address: string; location: EndpointLocation }> {
  const { location } = checkEndpoint(endpoint.origin, trusted)
  const host = endpoint.hostname.replace(/^\[|\]$/g, '')
  const found = isIP(host) ? [host] : await lookup(host).catch(() => [])
  const addresses = found.map(unmapped)
  const isAllowed = (address: string) =>
    !isMetadata(address) && (location === 'installation' || isPublic(address))
  const [first] = addresses
  if (!first) throw new EndpointRefusedError('not_found')
  if (!addresses.every(isAllowed)) throw new EndpointRefusedError('private_address')
  // Many hosts have an IPv6 name and no IPv6 route.
  return { address: addresses.find((address) => isIP(address) === 4) ?? first, location }
}
