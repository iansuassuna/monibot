import { describe, expect, test } from 'bun:test'
import { filterPipelines, languageLabel, modelLabel, ttsLabel, voiceOf } from './pipelines'

const entry = (name: string, llmModel: string, llmProvider = 'ollama') => ({
  id: name,
  name,
  version: 1,
  config: {
    llmModel,
    llmProvider,
    temperature: 0.4,
    reasoningEffort: null,
    embeddingModel: 'nomic',
    retrievalTopK: 4,
    retrievalMinScore: 0.3,
    speechService: 'speaches',
    vadModel: 'silero',
    sttModel: 'whisper-small',
    sttLanguage: 'pt',
    ttsModel: 'piper',
  },
})
const catalog = [
  entry('Referência', 'llama3.1:8b'),
  entry('Hospedada', 'meta/llama-3.1-8b', 'llm.example'),
]
const names = (search: string) => filterPipelines(catalog, search).map(({ name }) => name)

describe('filterPipelines', () => {
  test('ignores accents and case, on both sides', () => {
    expect(names('referencia')).toEqual(['Referência'])
    expect(names('HOSPÊDADA')).toEqual(['Hospedada'])
  })
  test('finds the provider by the name shown, and by its host', () => {
    expect(names('Ollama')).toEqual(['Referência'])
    expect(names('llm.example')).toEqual(['Hospedada'])
  })
  test('every word must match, in any order', () => {
    expect(names('8b hospedada')).toEqual(['Hospedada'])
    expect(names('8b gemma')).toEqual([])
  })
  test('blank searches show everything', () => {
    expect(names('  ')).toHaveLength(2)
  })
})

describe('voiceOf', () => {
  test('reads the voice and the language of a Piper model', () => {
    expect(voiceOf('speaches-ai/piper-pt_BR-faber-medium')).toEqual({
      voice: 'Faber',
      language: 'português (Brasil)',
    })
  })
  test('does not guess for any other model', () => {
    expect(voiceOf('hexgrad/Kokoro-82M')).toBeUndefined()
  })
})

describe('short labels', () => {
  test('drop only the organization of a model', () => {
    expect(modelLabel('Systran/faster-whisper-small')).toBe('faster-whisper-small')
    expect(modelLabel('llama3.1:8b')).toBe('llama3.1:8b')
  })
  test('tell apart two qualities of the same voice', () => {
    expect(ttsLabel('speaches-ai/piper-pt_BR-faber-medium')).toBe('Piper · Faber medium · pt-BR')
    expect(ttsLabel('speaches-ai/piper-pt_BR-faber-low')).toBe('Piper · Faber low · pt-BR')
  })
  test('say so when the voice is unknown', () => {
    expect(ttsLabel('hexgrad/Kokoro-82M')).toBe('Kokoro-82M · voz e idioma não informados')
  })
})

test('a language that is not a code is shown as it is', () => {
  expect(languageLabel('??')).toBe('??')
})
