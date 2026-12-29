import { describe, expect, test } from 'bun:test'
import type { Connection } from '@monibot/types'
import {
  connectionStatus,
  endpointRefusal,
  SERVICE_GROUPS,
  serviceName,
  serviceOf,
  stagesFound,
} from './connections'
import { ApiError } from './rpc'

const WORKING = {
  enabled: true,
  reachability: 'reachable',
  problem: null,
  credential: 'set',
  credentialProved: true,
  adapterId: 'openai-compatible',
  models: [],
  voices: null,
} as const satisfies Partial<Connection>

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

  test('a list that came in part does not send the reader to check a good address', () => {
    const llm = {
      connectionRevisionId: 'r',
      stage: 'llm' as const,
      model: 'm',
      languages: null,
      modes: null,
      interimText: null,
      voices: null,
      sampleRateHz: null,
    }
    const partial = { ...WORKING, problem: 'bad_response' as const }
    expect(connectionStatus({ ...partial, models: [llm] }).label).toBe('Funciona em parte')
    expect(connectionStatus(partial).label).toBe('Com problema')
  })

  test('an ElevenLabs key good for only some things says which one to allow', () => {
    const model = (part: 'batch' | 'streaming' | 'tts') => ({
      connectionRevisionId: 'r',
      stage: part === 'tts' ? part : ('stt' as const),
      model: 'm',
      languages: null,
      modes: part === 'tts' ? null : [part],
      interimText: null,
      voices: null,
      sampleRateHz: null,
    })
    const voice = {
      id: 'v',
      name: 'Ana',
      description: null,
      gender: null,
      age: null,
      accent: null,
      languages: null,
    }
    const statusOf = (parts: ('batch' | 'streaming' | 'tts')[], voices: Connection['voices']) =>
      connectionStatus({
        ...WORKING,
        adapterId: 'elevenlabs',
        models: parts.map(model),
        voices,
      })
    expect(statusOf(['batch', 'streaming', 'tts'], [voice])).toEqual({
      label: 'Funciona',
      variant: 'success',
    })
    expect(statusOf(['tts'], [voice]).detail).toContain('permite Speech to Text,')
    expect(statusOf(['batch', 'streaming'], []).detail).toContain(
      'permite Text to Speech, Models e Voices,'
    )
    expect(statusOf(['batch', 'streaming', 'tts'], []).detail).toContain('permite Voices,')
    // One of the two ways of transcribing is not all of that permission.
    expect(statusOf(['streaming', 'tts'], [voice]).detail).toContain('permite Speech to Text,')
    expect(statusOf([], [voice]).detail).toContain('permite Speech to Text e Models,')
    // Tested before voices were asked for: nothing is missing, as far as is known.
    expect(statusOf(['streaming'], null)).toMatchObject({ label: 'Funciona', variant: 'success' })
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

test('a service of the common format does what its list says, and may do all until it is tested', () => {
  const stages: Connection['stages'] = ['stt', 'llm', 'tts']
  const model = (stage: 'stt' | 'llm') => ({
    connectionRevisionId: 'r',
    stage,
    model: stage,
    languages: null,
    modes: null,
    interimText: null,
    voices: null,
    sampleRateHz: null,
  })
  const found = (adapterId: string, models: Connection['models']) =>
    stagesFound({ adapterId, stages, models })
  expect(found('openai-compatible', [model('llm'), model('stt')])).toEqual(['stt', 'llm'])
  expect(found('openai-compatible', [])).toEqual(stages)
  expect(found('elevenlabs', [model('stt')])).toEqual(stages)
})
