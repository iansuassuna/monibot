import { describe, expect, test } from 'bun:test'
import type { Connection, ConnectionVoice } from '@monibot/types'
import { voiceChoices, voiceFacts, voiceHint } from './voice-options'

const voice = (name: string, changes: Partial<ConnectionVoice> = {}): ConnectionVoice => ({
  id: name.toLowerCase(),
  name,
  description: null,
  gender: null,
  age: null,
  accent: null,
  languages: null,
  ...changes,
})
const connection = (voices: Connection['voices']): Connection => ({
  id: 'el',
  revisionId: 'el-1',
  revision: 1,
  name: 'ElevenLabs',
  source: 'managed',
  adapterId: 'elevenlabs',
  stages: ['stt', 'tts'],
  endpoint: 'https://api.elevenlabs.io',
  location: 'external',
  credential: 'set',
  enabled: true,
  reachability: 'reachable',
  checkedAt: null,
  problem: null,
  credentialProved: true,
  models: [],
  voices,
})
const namesOf = (voices: ConnectionVoice[]) =>
  voiceChoices(connection(voices), 'flash').map(({ name }) => name)

describe('voiceChoices', () => {
  test('the ones made for Portuguese come first, whatever the region', () => {
    const voices = [
      voice('Zoe', { languages: ['en'] }),
      voice('Bruno', { languages: ['en', 'pt-BR'] }),
      voice('Ana', { languages: ['pt'] }),
      // Another language whose code starts the same.
      voice('Pataxó', { languages: ['pth'] }),
      voice('Caio'),
    ]
    expect(namesOf(voices)).toEqual(['Ana', 'Bruno', 'Caio', 'Pataxó', 'Zoe'])
  })

  test('a connection that lists none has none', () => {
    expect(voiceChoices(connection(null), 'flash')).toEqual([])
    expect(voiceChoices(undefined, 'flash')).toEqual([])
  })
})

describe('what is said of a voice', () => {
  test('an unknown word is shown as the service wrote it', () => {
    const option = voice('Ana', { gender: 'female', age: 'middle-aged', accent: 'mineiro' })
    expect(voiceHint({ id: 'ana', name: 'Ana', option })).toBe('feminina · meia-idade')
    expect(voiceFacts(option)).toContainEqual({
      label: 'Sotaque',
      value: 'mineiro',
      tone: 'normal',
    })
  })

  test('nothing known is not a list of unknowns', () => {
    expect(voiceFacts(voice('Ana'))).toEqual([])
    expect(voiceHint({ id: 'x', name: 'Usar “x”', option: undefined })).toContain('não listou')
  })
})
