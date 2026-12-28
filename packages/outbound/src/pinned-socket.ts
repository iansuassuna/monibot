import { type Lookup, resolveEndpoint, type TrustedEndpoints } from './endpoint-policy'
import { pinTo, unlessAborted } from './pinned-fetch'

/** The connection was let out and did not open. `code` says why, and names no address. */
export class SocketFailedError extends Error {
  constructor(readonly code: 'TLS' | 'NOT_A_SOCKET' | 'UNREACHABLE') {
    super(`The WebSocket did not open: ${code}`)
    this.name = 'SocketFailedError'
  }
}

export interface PinnedSocket {
  send: (text: string) => void
  close: () => void
}

export interface PinnedSocketOptions {
  headers?: Record<string, string>
  /** Ends the connection, open or not. */
  signal: AbortSignal
  onMessage: (text: string) => void
  /** Once, after it was open: by either side, or by the network. */
  onClose: () => void
}

/** Opens a WebSocket at an `http(s)` address. Settles when it is open. */
export type PinnedConnect = (url: string, options: PinnedSocketOptions) => Promise<PinnedSocket>

/** What this uses of Bun's WebSocket, which takes headers and TLS options, unlike a browser's. */
interface ServerSocket {
  send: (text: string) => void
  close: () => void
  terminate: () => void
  addEventListener: (
    type: 'open' | 'message' | 'error' | 'close',
    listener: (event: { data?: unknown; message?: unknown }) => void
  ) => void
}
const ServerSocket = WebSocket as unknown as new (
  url: URL,
  options: { headers: Record<string, string>; tls?: { serverName: string } }
) => ServerSocket

/** Bun closes every failed connection with the same code: only the text tells them apart. */
function failureOf(message: string): SocketFailedError['code'] {
  if (message.includes('TLS handshake')) return 'TLS'
  return message.includes('Expected 101') ? 'NOT_A_SOCKET' : 'UNREACHABLE'
}

/**
 * The WebSocket of `createPinnedFetch`, under the same rules: the checked address, the certificate
 * of the name, no redirects.
 */
export function createPinnedConnect({
  trusted,
  lookup,
}: {
  trusted: TrustedEndpoints
  lookup?: Lookup
}): PinnedConnect {
  return async (address, { headers, signal, onMessage, onClose }) => {
    const url = new URL(address)
    const { address: checked } = await unlessAborted(resolveEndpoint(url, trusted, lookup), signal)
    const { target, tls } = pinTo(url, checked)
    target.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const socket = new ServerSocket(target, { headers: { ...headers, host: url.host }, tls })

    return new Promise((resolve, reject) => {
      let isOpen = false
      const abort = () => {
        reject(signal.reason)
        socket.terminate()
      }
      signal.addEventListener('abort', abort, { once: true })
      socket.addEventListener('open', () => {
        isOpen = true
        resolve({ send: (text) => socket.send(text), close: () => socket.close() })
      })
      socket.addEventListener('message', ({ data }) => {
        if (typeof data === 'string') onMessage(data)
      })
      socket.addEventListener('error', ({ message }) => {
        reject(new SocketFailedError(failureOf(String(message))))
      })
      socket.addEventListener('close', () => {
        signal.removeEventListener('abort', abort)
        if (isOpen) onClose()
        reject(new SocketFailedError('UNREACHABLE'))
      })
    })
  }
}
