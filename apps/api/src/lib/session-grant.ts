import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto'
import type { VaultKeys } from './credential-vault'

/** From the dispatch to the worker asking, which it does before joining the call. */
export const GRANT_TTL_MS = 5 * 60_000

const FORMAT = 'g1'

/**
 * Proof that the API sent a worker to one session, without which `AGENT_SECRET` would open the
 * credentials of all of them. It goes in the job's metadata, where LiveKit can read it, so it is
 * worth nothing without that secret.
 */
export interface SessionGrants {
  issue(sessionId: string, nowMs: number): string
  verify(grant: string, sessionId: string, nowMs: number): boolean
}

/**
 * Signed with a key derived from the vault's, and not with `AGENT_SECRET`: the worker has that one
 * and could sign its own. Undefined without keys, when there is no credential to ask for either.
 */
export function createSessionGrants(keys: VaultKeys): SessionGrants | undefined {
  if (keys.size === 0) return undefined
  const signingKeys = new Map(
    [...keys].map(([version, key]) => [
      version,
      Buffer.from(hkdfSync('sha256', key, '', 'monibot session grant', 32)),
    ])
  )
  const current = Math.max(...keys.keys())

  const sign = (version: number, expiresAt: number, sessionId: string) => {
    const key = signingKeys.get(version)
    return key && createHmac('sha256', key).update(`${FORMAT}.${version}.${expiresAt}.${sessionId}`)
  }

  return {
    issue(sessionId, nowMs) {
      const expiresAt = nowMs + GRANT_TTL_MS
      const mac = sign(current, expiresAt, sessionId)?.digest('base64url')
      return [FORMAT, current, expiresAt, mac].join('.')
    },
    verify(grant, sessionId, nowMs) {
      const [, version, expiresAt, mac] = /^g1\.(\d+)\.(\d+)\.([\w-]+)$/.exec(grant) ?? []
      if (!version || !expiresAt || !mac) return false
      const expected = sign(Number(version), Number(expiresAt), sessionId)?.digest()
      const provided = Buffer.from(mac, 'base64url')
      return (
        expected !== undefined &&
        expected.length === provided.length &&
        timingSafeEqual(expected, provided) &&
        nowMs < Number(expiresAt)
      )
    },
  }
}
