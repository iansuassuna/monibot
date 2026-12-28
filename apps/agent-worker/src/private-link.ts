import { createPinnedFetch, isPublic, type Lookup, resolveEndpoint } from '@monibot/outbound'

/** The API's address would carry credentials in the clear over the internet. */
export class ExposedLinkError extends Error {
  constructor() {
    super('Credentials need HTTPS, or a private network, between the worker and the API')
    this.name = 'ExposedLinkError'
  }
}

/**
 * A `fetch` for the answers that have credentials in them. Without TLS it only talks to an address
 * inside a private network, and connects to the very one it checked.
 */
export async function privateLink(apiUrl: string, lookup?: Lookup) {
  const { origin, protocol } = new URL(apiUrl)
  const trusted = new Set([origin])
  if (protocol === 'https:') return createPinnedFetch({ trusted, lookup })
  const { address } = await resolveEndpoint(new URL(origin), trusted, lookup)
  if (isPublic(address)) throw new ExposedLinkError()
  return createPinnedFetch({ trusted, lookup: async () => [address] })
}
