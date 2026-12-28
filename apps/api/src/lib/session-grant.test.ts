import { describe, expect, test } from 'bun:test'
import { randomBytes } from 'node:crypto'
import { parseVaultKeys } from './credential-vault'
import { createSessionGrants, GRANT_TTL_MS } from './session-grant'

const key = () => randomBytes(32).toString('base64')
const OLD = key()
const NEW = key()
const grantsWith = (value: string) => {
  const grants = createSessionGrants(parseVaultKeys(value))
  if (!grants) throw new Error('No key in the test')
  return grants
}

const SESSION = '3f0f2b0e-6f0a-4c57-9d5e-0d2b8a1c7e11'
const OTHER = '9a1d3c55-1b7e-4f0b-8c39-5b5f2f1f0a22'
const NOW = 1_800_000_000_000

describe('session grants', () => {
  test('opens its own session until it expires, and no other', () => {
    const grants = grantsWith(`1:${OLD}`)
    const grant = grants.issue(SESSION, NOW)
    expect(grants.verify(grant, SESSION, NOW)).toBe(true)
    expect(grants.verify(grant, SESSION, NOW + GRANT_TTL_MS - 1)).toBe(true)
    expect(grants.verify(grant, SESSION, NOW + GRANT_TTL_MS)).toBe(false)
    expect(grants.verify(grant, OTHER, NOW)).toBe(false)
  })

  test('a later expiry written over it is not believed', () => {
    const grants = grantsWith(`1:${OLD}`)
    const [format, version, , mac] = grants.issue(SESSION, NOW).split('.')
    const forged = [format, version, NOW + 10 * GRANT_TTL_MS, mac].join('.')
    expect(grants.verify(forged, SESSION, NOW)).toBe(false)
  })

  test('one signed with another key is refused, as is what is not a grant', () => {
    const grants = grantsWith(`1:${OLD}`)
    expect(grants.verify(grantsWith(`1:${NEW}`).issue(SESSION, NOW), SESSION, NOW)).toBe(false)
    for (const text of ['', 'g1', 'g1.1.x.y', `g1.7.${NOW + 1000}.abc`, 'g1.1..', '....']) {
      expect(grants.verify(text, SESSION, NOW)).toBe(false)
    }
  })

  test('one issued just before a new key was added still works', () => {
    const grant = grantsWith(`1:${OLD}`).issue(SESSION, NOW)
    expect(grantsWith(`1:${OLD},2:${NEW}`).verify(grant, SESSION, NOW)).toBe(true)
  })

  test('has neither the key nor anything it seals', () => {
    const grant = grantsWith(`1:${OLD}`).issue(SESSION, NOW)
    expect(grant).not.toContain(OLD)
    expect(grant.length).toBeLessThan(100)
  })
})
