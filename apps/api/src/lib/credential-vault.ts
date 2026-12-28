import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const ALGORITHM = 'aes-256-gcm'
const KEY_BYTES = 32
const IV_BYTES = 12
const TAG_BYTES = 16
const FORMAT = 'v1'

export type VaultKeys = ReadonlyMap<number, Buffer>

/**
 * Reads `CONNECTIONS_KEYS`: `version:key` pairs separated by commas, each key 32 random bytes in
 * base64. The highest version seals; the others only open what they sealed. Errors never quote the
 * value, since they reach the logs.
 */
export function parseVaultKeys(value: string | undefined): VaultKeys {
  const keys = new Map<number, Buffer>()
  if (!value) return keys
  for (const entry of value.split(',')) {
    const [, version, encoded] = /^\s*([1-9]\d{0,5}):([A-Za-z0-9+/]+={0,2})\s*$/.exec(entry) ?? []
    const key = Buffer.from(encoded ?? '', 'base64')
    if (!version || key.length !== KEY_BYTES) {
      throw new Error(
        'CONNECTIONS_KEYS must be a list of version:key, each key 32 random bytes in base64'
      )
    }
    if (keys.has(Number(version))) {
      throw new Error(`CONNECTIONS_KEYS repeats version ${version}`)
    }
    keys.set(Number(version), key)
  }
  return keys
}

/** Seals the credentials of connections. `owner` is the revision one belongs to: it opens nowhere else. */
export interface CredentialVault {
  seal(credential: string, owner: string): string
  /** Throws when the credential was changed, belongs to another owner, or its key is gone. */
  open(sealed: string, owner: string): string
  /** Whether it was sealed with the newest key. */
  isCurrent(sealed: string): boolean
}

/** Undefined without keys: nothing may then be stored, least of all in plain text. */
export function createVault(keys: VaultKeys): CredentialVault | undefined {
  const version = Math.max(0, ...keys.keys())
  const current = keys.get(version)
  if (!current) return undefined

  // The header is authenticated too: it says which key and which owner the text is for.
  const boundTo = (keyVersion: number, owner: string) =>
    Buffer.from(`${FORMAT}.${keyVersion}.connection-credential.${owner}`)

  return {
    seal(credential, owner) {
      const iv = randomBytes(IV_BYTES)
      const cipher = createCipheriv(ALGORITHM, current, iv, { authTagLength: TAG_BYTES })
      cipher.setAAD(boundTo(version, owner))
      const text = Buffer.concat([cipher.update(credential, 'utf8'), cipher.final()])
      const parts = [iv, cipher.getAuthTag(), text].map((part) => part.toString('base64url'))
      return [FORMAT, version, ...parts].join('.')
    },
    open(sealed, owner) {
      const [format, sealedWith, iv, tag, text] = sealed.split('.')
      if (format !== FORMAT || !iv || !tag || !text) {
        throw new Error('The stored credential has an unknown format')
      }
      const key = keys.get(Number(sealedWith))
      if (!key) throw new Error(`CONNECTIONS_KEYS lacks version ${Number(sealedWith)}`)
      const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(iv, 'base64url'), {
        authTagLength: TAG_BYTES,
      })
      decipher.setAAD(boundTo(Number(sealedWith), owner))
      decipher.setAuthTag(Buffer.from(tag, 'base64url'))
      return Buffer.concat([
        decipher.update(Buffer.from(text, 'base64url')),
        decipher.final(),
      ]).toString('utf8')
    },
    isCurrent: (sealed) => sealed.startsWith(`${FORMAT}.${version}.`),
  }
}
