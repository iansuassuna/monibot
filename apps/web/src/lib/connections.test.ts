import { describe, expect, test } from 'bun:test'
import {
  connectionStatus,
  endpointRefusal,
  SERVICE_GROUPS,
  serviceName,
  serviceOf,
} from './connections'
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

describe('serviceOf', () => {
  const at = (adapterId: string, endpoint: string) => ({ adapterId, endpoint })

  test('a shared protocol is told apart by the host', () => {
    const name = (endpoint: string) => serviceName(at('openai-compatible', endpoint))
    expect(name('https://openrouter.ai/api/v1')).toBe('OpenRouter')
    expect(name('https://api.groq.com/openai/v1')).toBe('Groq')
    expect(name('https://openrouter.ai.exemplo.com/v1')).toBe('Compatível com a API da OpenAI')
  })
  test('another region of the same company is still the company', () => {
    expect(serviceName(at('elevenlabs', 'https://api.eu.residency.elevenlabs.io'))).toBe(
      'ElevenLabs'
    )
  })
  test("the installation's own services say which program runs them", () => {
    expect(serviceName(at('ollama', 'http://ollama:11434'))).toBe('Ollama')
    expect(serviceName(at('speaches', 'http://speaches:8000'))).toBe('Speaches')
  })
  test('every service of the form finds itself again from what it saves', () => {
    for (const service of SERVICE_GROUPS.flatMap(({ services }) => services)) {
      const saved = at(service.adapterId, service.endpoint ?? 'https://meu-servidor.example/v1')
      expect(serviceOf(saved).id).toBe(service.id)
    }
  })
})
