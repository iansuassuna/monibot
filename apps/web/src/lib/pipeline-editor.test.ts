import { describe, expect, test } from 'bun:test'
import {
  type Connection,
  environmentConnections,
  type PipelineConfigV2,
  type PipelineEditorCatalog,
} from '@monibot/types'
import { checkConfig, connectionOptions, withConnection } from './pipeline-editor'

const [speaches, ollama, hosted] = environmentConnections({
  ollamaUrl: 'http://ollama:11434',
  speachesUrl: 'http://speaches:8000',
  hosted: { baseUrl: 'https://llm.example/v1', apiKey: 'k', model: 'grande' },
})
if (!speaches || !ollama || !hosted) throw new Error('The environment has three connections')

const connection = (
  base: Omit<Connection, 'revision' | 'problem' | 'credentialProved' | 'models'>,
  models: [stage: Connection['stages'][number], model: string][]
): Connection => ({
  ...base,
  revision: null,
  problem: null,
  credentialProved: null,
  models: models.map(([stage, model]) => ({
    connectionRevisionId: base.revisionId,
    stage,
    model,
    languages: null,
    modes: null,
    interimText: null,
    voices: null,
    sampleRateHz: null,
  })),
})

const old = { ...hosted, id: 'antiga', name: 'Antiga', revisionId: 'antiga-1' }
const catalog: PipelineEditorCatalog = {
  connections: [
    connection(speaches, [
      ['stt', 'whisper'],
      ['tts', 'piper-pt_BR-faber-medium'],
    ]),
    connection(ollama, [
      ['llm', 'llama'],
      ['embeddings', 'nomic'],
    ]),
    connection(hosted, [['llm', 'grande']]),
    connection(old, []),
    connection({ ...hosted, id: 'parada', name: 'Parada', revisionId: 'p-1', enabled: false }, []),
  ],
  currentRevisionIds: [speaches, ollama, hosted, { revisionId: 'p-1' }].map((c) => c.revisionId),
  indexedEmbeddingModel: 'nomic',
  templates: [],
}
const on = ({ adapterId, revisionId }: typeof hosted) => ({
  adapterId,
  connectionRevisionId: revisionId,
})
const config: PipelineConfigV2 = {
  schemaVersion: 2,
  vad: { adapterId: 'silero' },
  stt: { ...on(speaches), model: 'whisper', language: 'pt', mode: 'batch' },
  retrieval: { embeddings: { ...on(ollama), model: 'nomic' }, topK: 4, minScore: 0.3 },
  llm: { ...on(hosted), model: 'grande', temperature: 0.4, reasoningEffort: 'low' },
  tts: { ...on(speaches), model: 'piper-pt_BR-faber-medium', voice: 'faber' },
}

test('the base configuration has no problem', () => {
  expect(checkConfig(config, catalog)).toEqual([])
})

describe('withConnection', () => {
  test('nothing of the last service is left that the new one would refuse', () => {
    const next = withConnection(config, 'llm', ollama.revisionId, catalog)
    expect(next.llm).toEqual({
      ...on(ollama),
      model: 'llama',
      temperature: 0.4,
      reasoningEffort: null,
    })
    expect(checkConfig(next, catalog)).toEqual([])
  })
  test('the way of transcribing follows the connection, both ways', () => {
    const live = { ...hosted, id: 'el', name: 'ElevenLabs', revisionId: 'el-1' }
    const withLive: PipelineEditorCatalog = {
      ...catalog,
      connections: [
        ...catalog.connections,
        connection({ ...live, adapterId: 'elevenlabs', stages: ['stt'] }, [
          ['stt', 'scribe_v2_realtime'],
        ]),
      ],
      currentRevisionIds: [...catalog.currentRevisionIds, 'el-1'],
    }
    const next = withConnection(config, 'stt', 'el-1', withLive)
    expect(next.stt).toMatchObject({ model: 'scribe_v2_realtime', mode: 'streaming' })
    expect(checkConfig(next, withLive)).toEqual([])
    expect(withConnection(next, 'stt', speaches.revisionId, withLive).stt).toEqual(config.stt)
  })

  test('without a list of models, it asks for one instead of keeping the last', () => {
    expect(withConnection(config, 'llm', 'antiga-1', catalog).llm.model).toBe('')
  })
})

describe('connectionOptions', () => {
  test('offers only current, enabled connections of the stage', () => {
    const labels = connectionOptions(catalog, 'llm', hosted.revisionId).map(({ label }) => label)
    expect(labels).toEqual(['Modelos deste servidor', 'llm.example'])
  })
  test('a choice that is no longer offered stays in its field, and says why', () => {
    const labelOf = (id: string) =>
      connectionOptions(catalog, 'llm', id).find(({ revisionId }) => revisionId === id)?.label
    expect(labelOf('antiga-1')).toBe('Antiga (endereço antigo)')
    expect(labelOf('p-1')).toBe('Parada')
    expect(labelOf('sumiu')).toBe('Conexão desconhecida')
  })
})
