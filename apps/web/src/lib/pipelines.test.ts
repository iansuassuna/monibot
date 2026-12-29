import { describe, expect, test } from 'bun:test'
import {
  describeDestinations,
  filterPipelines,
  languageLabel,
  modelLabel,
  type PipelineEntry,
  summarize,
  ttsLabel,
  voiceOf,
} from './pipelines'

const entry = (name: string, llmModel: string, llmProvider = 'ollama') => ({
  id: name,
  name,
  version: 1,
  services: {},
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

describe('describeDestinations', () => {
  const at = (location: 'installation' | 'external', name: string) => ({
    name,
    host: `${name.toLowerCase()}.example`,
    location,
  })
  const entryOn = (stt: string, llm: string, tts: string): PipelineEntry => ({
    id: 'v2',
    name: 'v2',
    version: 1,
    services: { local: at('installation', 'Speaches'), a: at('external', 'Alfa') },
    config: {
      schemaVersion: 2,
      vad: { adapterId: 'silero' },
      stt: { ...stage(stt), language: 'pt', mode: 'batch' },
      retrieval: { embeddings: stage('local'), topK: 4, minScore: 0.3 },
      llm: { ...stage(llm), temperature: 0.4, reasoningEffort: null },
      tts: { ...stage(tts), voice: 'faber' },
    },
  })
  const stage = (connectionRevisionId: string) => ({
    adapterId: 'speaches',
    connectionRevisionId,
    model: 'm',
  })
  const textOf = (...stages: [string, string, string]) =>
    describeDestinations(summarize(entryOn(...stages)), true)

  test('says that the student’s voice leaves, even when the LLM is local', () => {
    expect(textOf('a', 'local', 'local')).toBe('O áudio do aluno vai para Alfa (alfa.example).')
  })
  test('only claims that nothing leaves when nothing does', () => {
    expect(textOf('local', 'local', 'local')).toContain('sem provedor externo')
    expect(textOf('local', 'local', 'a')).toContain('O texto das respostas vai para Alfa')
    expect(textOf('local', 'a', 'local')).toContain('O áudio não sai')
  })
  test('the LLM that was in the .env does not become one of this installation', () => {
    expect(textOf('local', 'env-hosted-llm-16f0', 'local')).toContain('vão para Serviço do .env')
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
