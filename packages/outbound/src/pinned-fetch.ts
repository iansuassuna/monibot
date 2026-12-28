import { isIP } from 'node:net'
import {
  EndpointRefusedError,
  type Lookup,
  resolveEndpoint,
  type TrustedEndpoints,
} from './endpoint-policy'

export type PinnedFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

/** Rejects when the signal aborts, for work that cannot be cancelled itself. */
export function unlessAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

/** The same URL at the checked address, and the name its certificate must have. */
export function pinTo(url: URL, address: string): { target: URL; tls?: { serverName: string } } {
  const target = new URL(url)
  target.hostname = isIP(address) === 6 ? `[${address}]` : address
  // A name, and never an address, is what a certificate is checked against.
  const hasName = url.protocol === 'https:' && !isIP(url.hostname.replace(/^\[|\]$/g, ''))
  return { target, ...(hasName ? { tls: { serverName: url.hostname } } : {}) }
}

/**
 * A `fetch` that applies the endpoint policy to the connection itself: it connects to the address
 * that was checked, so a name that changes its answer in between gains nothing. TLS still verifies
 * the certificate against the name. Redirects are refused.
 */
export function createPinnedFetch({
  trusted,
  lookup,
}: {
  trusted: TrustedEndpoints
  lookup?: Lookup
}): PinnedFetch {
  return async (input, init) => {
    const request =
      input instanceof Request ? new Request(input, init) : new Request(String(input), init)
    const url = new URL(request.url)
    const { address } = await unlessAborted(resolveEndpoint(url, trusted, lookup), request.signal)

    const headers = new Headers(request.headers)
    headers.set('host', url.host)
    const { target, tls } = pinTo(url, address)
    const response = await fetch(target, {
      method: request.method,
      headers,
      body: request.body ? await request.arrayBuffer() : undefined,
      signal: request.signal,
      redirect: 'manual',
      ...(init?.keepalive === false ? { keepalive: false } : {}),
      ...(tls ? { tls } : {}),
    })
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel()
      throw new EndpointRefusedError('redirected')
    }
    return response
  }
}
