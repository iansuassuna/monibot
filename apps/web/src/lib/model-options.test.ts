import { describe, expect, test } from 'bun:test'
import type { Connection, ModelDetails, ModelOption, ModelProvider } from '@monibot/types'
import { findChoices } from './choices'
import {
  modelChoices,
  modelFacts,
  modelHint,
  providerHint,
  providerLabel,
  providersFact,
} from './model-options'

const UNKNOWN: ModelDetails = {
  name: null,
  contextTokens: null,
  pricePerMillionTokens: null,
  acceptsTemperature: null,
  reasoning: null,
  reasoningEfforts: null,
  retiresOn: null,
}
const option = (model: string, changes: Partial<ModelOption> = {}): ModelOption => ({
  connectionRevisionId: 'r1',
  stage: 'llm',
  model,
  languages: null,
  modes: null,
  interimText: null,
  voices: null,
  sampleRateHz: null,
  ...changes,
})
const connection = (models: ModelOption[]): Connection => ({
  id: 'c1',
  revisionId: 'r1',
  revision: 1,
  name: 'OpenRouter',
  source: 'managed',
  adapterId: 'openai-compatible',
  stages: ['llm'],
  endpoint: 'https://openrouter.ai/api/v1',
  location: 'external',
  credential: 'set',
  enabled: true,
  reachability: 'reachable',
  checkedAt: null,
  problem: null,
  credentialProved: true,
  models,
  voices: null,
})
const named = (model: string, name: string) => option(model, { details: { ...UNKNOWN, name } })
const llama = named('meta-llama/llama-3.1-8b-instruct', 'Meta: Llama 3.1 8B Instruct')
const choices = modelChoices(
  connection([
    named('openai/gpt', 'OpenAI: GPT'),
    llama,
    option('whisper', { stage: 'stt' }),
    option('sem-nome'),
  ]),
  'llm'
)

describe('findChoices', () => {
  const idsOf = (search: string, inUse = '') => {
    const { listed, unlisted } = findChoices(choices, search, inUse)
    return [listed.map(({ id }) => id), unlisted?.id]
  }

  test('finds by the name people read and by the one the service uses, in any order', () => {
    expect(idsOf('8b meta')).toEqual([[llama.model], '8b meta'])
    expect(idsOf('llama-3.1')).toEqual([[llama.model], 'llama-3.1'])
    expect(idsOf('')[0]).toHaveLength(3)
  })

  test('what has the words together comes first, however the name is written', () => {
    const dated = modelChoices(
      connection([named('a/gpt-4o-2024-05-13', 'GPT-4o (2024-05-13)'), named('a/gpt-5', 'GPT-5')]),
      'llm'
    )
    expect(findChoices(dated, 'gpt 5', '').listed.map(({ name }) => name)).toEqual([
      'GPT-5',
      'GPT-4o (2024-05-13)',
    ])
  })

  test('a model that is listed is never offered again as an unknown one', () => {
    expect(idsOf(` ${llama.model} `)).toEqual([[llama.model], undefined])
    expect(idsOf('', llama.model)[1]).toBeUndefined()
  })

  test('the model in use stays on the list even when the service no longer lists it', () => {
    expect(idsOf('', 'aposentado')[1]).toBe('aposentado')
    expect(idsOf('gpt', 'aposentado')[1]).toBe('gpt')
  })
})

test('a voice model says how many of its voices speak Portuguese, and names those first', () => {
  const voices = ['cs-CZ-Grant', 'da-DK-Grant', 'en-US-Ethan', 'pt-BR-Luana', 'pt-PT-Rui']
  const model = option('voz', { stage: 'tts', voices })
  const choice = { id: 'voz', name: 'Voz', option: model }
  expect(modelHint(choice, 'openai-compatible')).toBe('5 vozes, 2 em português')
  expect(modelFacts(model, 'openai-compatible')[0]?.value).toBe(
    'pt-BR-Luana, pt-PT-Rui, cs-CZ-Grant e mais 2'
  )
  const foreign = { ...choice, option: { ...model, voices: ['af_bella', 'zm_yunxi'] } }
  expect(modelHint(foreign, 'openai-compatible')).toBe('2 vozes')
})

describe('modelFacts', () => {
  const factsOf = (details: Partial<ModelDetails>, adapterId = 'openai-compatible') =>
    Object.fromEntries(
      modelFacts(option('m', { details: { ...UNKNOWN, ...details } }), adapterId).map(
        ({ label, value, tone }) => [label, `${tone}: ${value.replace(/\s/g, ' ')}`]
      )
    )

  test('what the service does not say is unknown, and never a “no” or a zero', () => {
    const facts = factsOf({})
    expect(new Set(Object.values(facts))).toEqual(new Set(['unknown: O serviço não informa']))
    expect(modelFacts(option('m'), 'openai-compatible')).toEqual([])
  })

  test('a very low price does not become zero, and a free model does not become unknown', () => {
    expect(factsOf({ pricePerMillionTokens: { input: 0.02, output: 0.004 } })).toMatchObject({
      'Preço para ler': 'normal: US$ 0,02 por milhão de tokens',
      'Preço para escrever': 'normal: US$ 0,004 por milhão de tokens',
    })
    expect(factsOf({ pricePerMillionTokens: { input: 0, output: 0 } })['Preço para ler']).toBe(
      'normal: US$ 0,00 por milhão de tokens'
    )
  })

  test('the day a model leaves is the one the service wrote, in any time zone', () => {
    expect(factsOf({ retiresOn: '2027-01-28' })['Sai do ar em']).toBe('warning: 28/01/2027')
  })

  test('says when the text of a transcription comes, from the model or from its protocol', () => {
    const timing = (changes: Partial<ModelOption>, adapterId: string) =>
      modelFacts(option('m', { stage: 'stt', ...changes }), adapterId)[0]?.value
    expect(timing({}, 'speaches')).toStartWith('Depois')
    expect(timing({ model: 'scribe_v3_live' }, 'elevenlabs')).toStartWith('Ao vivo')
    expect(timing({ model: 'scribe_v3' }, 'elevenlabs')).toStartWith('Depois')
    expect(timing({ modes: ['streaming'] }, 'elevenlabs')).toStartWith('Ao vivo')
  })
})

test('the line under a name is never empty, nor the name again', () => {
  const [choice] = modelChoices(connection([option('gpt')]), 'llm')
  expect(choice && modelHint(choice, 'openai-compatible')).toBe('Sem detalhes')
})

describe('who runs a model', () => {
  const provider = (id: string, changes: Partial<ModelProvider> = {}): ModelProvider => ({
    id,
    name: 'DeepInfra',
    quantization: null,
    contextTokens: null,
    pricePerMillionTokens: null,
    acceptsTemperature: null,
    ...changes,
  })

  test('two offers of one company never look the same', () => {
    expect(providerLabel(provider('deepinfra/fp8', { quantization: 'fp8' }))).toBe(
      'DeepInfra · fp8'
    )
    expect(providerLabel(provider('deepinfra/turbo', { quantization: 'fp8' }))).toBe(
      'DeepInfra · turbo · fp8'
    )
    expect(providerLabel(provider('deepinfra'))).toBe('DeepInfra')
  })

  test('counts companies and not offers, and knows nothing without an answer', () => {
    const offers = ['A', 'A', 'B', 'C', 'D'].map((name, index) => provider(`${index}`, { name }))
    expect(providersFact(offers).value).toBe('A, B, C e mais 1')
    expect(providersFact(offers.slice(0, 4)).value).toBe('A, B, C')
    expect(providersFact(undefined).tone).toBe('unknown')
    expect(providersFact([]).tone).toBe('unknown')
  })

  test('warns of a choice whose questions would all be refused', () => {
    const picky = [provider('groq', { acceptsTemperature: false })]
    expect(providerHint('groq', picky, 0)?.tone).toBe('warning')
    expect(providerHint('groq', picky, null)).toBeUndefined()
    expect(providerHint('sumiu', picky, null)?.tone).toBe('warning')
    expect(providerHint(undefined, picky, 0)).toBeUndefined()
  })
})
