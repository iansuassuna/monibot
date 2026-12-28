import { describe, expect, test } from 'bun:test'
import { randomBytes } from 'node:crypto'
import { createVault, parseVaultKeys } from './credential-vault'

const key = () => randomBytes(32).toString('base64')
const OLD = key()
const NEW = key()
const vaultWith = (value: string) => {
  const vault = createVault(parseVaultKeys(value))
  if (!vault) throw new Error('No key in the test')
  return vault
}

describe('parseVaultKeys', () => {
  test('without a key there is no vault, rather than one that keeps plain text', () => {
    expect(createVault(parseVaultKeys(undefined))).toBeUndefined()
    expect(createVault(parseVaultKeys(''))).toBeUndefined()
  })

  test('refuses a short key, a repeated version and a missing one, without quoting the key', () => {
    const short = randomBytes(16).toString('base64')
    for (const value of [`1:${short}`, `1:${OLD},1:${NEW}`, OLD, `1:${OLD},`, `0:${OLD}`]) {
      let message = ''
      try {
        parseVaultKeys(value)
      } catch (error) {
        message = String(error)
      }
      expect(message).toContain('CONNECTIONS_KEYS')
      expect(message).not.toContain(OLD)
      expect(message).not.toContain(short)
    }
  })
})

describe('credential vault', () => {
  test('gives back what it sealed, and never seals the same text the same way', () => {
    const vault = vaultWith(`1:${OLD}`)
    const sealed = vault.seal('sk-segredo', 'rev-a')
    expect(sealed).not.toContain('sk-segredo')
    expect(vault.seal('sk-segredo', 'rev-a')).not.toBe(sealed)
    expect(vault.open(sealed, 'rev-a')).toBe('sk-segredo')
  })

  test('a credential copied to another connection does not open there', () => {
    const vault = vaultWith(`1:${OLD}`)
    const sealed = vault.seal('sk-segredo', 'rev-a')
    expect(() => vault.open(sealed, 'rev-b')).toThrow()
  })

  test('a changed credential does not open', () => {
    const vault = vaultWith(`1:${OLD}`)
    const parts = vault.seal('sk-segredo', 'rev-a').split('.')
    const last = parts.pop() ?? ''
    const flipped = (last.startsWith('A') ? 'B' : 'A') + last.slice(1)
    expect(() => vault.open([...parts, flipped].join('.'), 'rev-a')).toThrow()
    expect(() => vault.open('sk-segredo', 'rev-a')).toThrow()
  })

  test('after a new key, old credentials still open and new ones use the new key', () => {
    const sealed = vaultWith(`1:${OLD}`).seal('antiga', 'rev-a')
    const rotated = vaultWith(`1:${OLD},2:${NEW}`)
    expect(rotated.open(sealed, 'rev-a')).toBe('antiga')
    expect(rotated.isCurrent(sealed)).toBe(false)
    const again = rotated.seal('antiga', 'rev-a')
    expect(rotated.isCurrent(again)).toBe(true)
    expect(vaultWith(`2:${NEW}`).open(again, 'rev-a')).toBe('antiga')
  })

  test('the newest version is the current one, whatever the order in the variable', () => {
    const sealed = vaultWith(`2:${NEW},1:${OLD}`).seal('x', 'rev-a')
    expect(vaultWith(`2:${NEW}`).open(sealed, 'rev-a')).toBe('x')
  })

  test('without the key that sealed it, says which version is missing and nothing else', () => {
    const sealed = vaultWith(`1:${OLD}`).seal('sk-segredo', 'rev-a')
    expect(() => vaultWith(`2:${NEW}`).open(sealed, 'rev-a')).toThrow(/version 1/)
  })
})
