import { describe, expect, test } from 'bun:test'
import { connectionStatus, endpointRefusal } from './connections'
import { ApiError } from './rpc'

const WORKING = {
  enabled: true,
  reachability: 'reachable',
  problem: null,
  credential: 'set',
  credentialProved: true,
} as const

describe('connectionStatus', () => {
  test('a service that lists its models to anyone does not prove the credential', () => {
    expect(connectionStatus(WORKING).label).toBe('Funciona')
    expect(connectionStatus({ ...WORKING, credentialProved: false }).label).toBe('Responde')
    expect(
      connectionStatus({ ...WORKING, credential: 'not_needed', credentialProved: null }).label
    ).toBe('Funciona')
  })

  test('never tested is not a failure', () => {
    const untested = { ...WORKING, reachability: 'not_verified', credentialProved: null } as const
    expect(connectionStatus(untested).variant).toBe('secondary')
  })

  test('what stops it from being used comes before the last test', () => {
    expect(connectionStatus({ ...WORKING, enabled: false }).label).toBe('Desativada')
    expect(connectionStatus({ ...WORKING, credential: 'missing' }).label).toBe('Sem credencial')
  })
})

describe('endpointRefusal', () => {
  test('explains a refused address and leaves every other error alone', () => {
    const refused = (details: unknown) => new ApiError(422, 'VALIDATION_ERROR', 'no', details)
    expect(endpointRefusal(refused({ reason: 'https_required' }))).toContain('https://')
    expect(endpointRefusal(refused({ reason: 'constructor' }))).toBeUndefined()
    expect(endpointRefusal(refused(undefined))).toBeUndefined()
    expect(endpointRefusal(new Error('offline'))).toBeUndefined()
  })
})
