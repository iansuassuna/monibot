import { describe, expect, test } from 'bun:test'
import {
  type Connection,
  environmentConnections,
  type ModelDetails,
  type PipelineConfigV2,
  type PipelineEditorCatalog,
} from '@monibot/types'
import {
  checkConfig,
  connectionOptions,
  effortsOf,
  refusesTemperature,
  withConnection,
  withModel,
} from './pipeline-editor'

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

  test('with many models, it asks for one: the first of the list is nobody’s choice', () => {
    const many: PipelineEditorCatalog = {
      ...catalog,
      connections: [
        connection({ ...hosted, revisionId: 'muitos' }, [
          ['llm', 'primeiro'],
          ['llm', 'segundo'],
        ]),
      ],
    }
    expect(withConnection(config, 'llm', 'muitos', many).llm.model).toBe('')
  })

  test('who runs the model stays only while the model and OpenRouter do', () => {
    const router = { ...hosted, name: 'OpenRouter', endpoint: 'https://openrouter.ai/api/v1' }
    const routed: PipelineEditorCatalog = {
      ...catalog,
      connections: [
        ...catalog.connections,
        connection({ ...router, revisionId: 'or-1' }, [
          ['llm', 'grande'],
          ['llm', 'outro'],
        ]),
        connection({ ...router, revisionId: 'or-2' }, [['llm', 'grande']]),
      ],
    }
    const chosen: PipelineConfigV2 = {
      ...config,
      llm: { ...config.llm, connectionRevisionId: 'or-1', provider: 'groq' },
    }
    expect(withConnection(chosen, 'llm', 'or-2', routed).llm.provider).toBe('groq')
    expect(withModel(chosen, 'llm', 'outro', routed).llm.provider).toBeUndefined()
    const elsewhere = withConnection(chosen, 'llm', hosted.revisionId, routed)
    expect(elsewhere.llm.provider).toBeUndefined()
    expect(checkConfig(elsewhere, routed)).toEqual([])
  })

  test('without a list of models, it asks for one instead of keeping the last', () => {
    expect(withConnection(config, 'llm', 'antiga-1', catalog).llm.model).toBe('')
  })
})

describe('withModel', () => {
  const details = (changes: Partial<ModelDetails>): ModelDetails => ({
    name: null,
    contextTokens: null,
    pricePerMillionTokens: null,
    acceptsTemperature: null,
    reasoning: null,
    reasoningEfforts: null,
    retiresOn: null,
    ...changes,
  })
  const told = connection(hosted, [
    ['llm', 'grande'],
    ['llm', 'pensador'],
    ['llm', 'calado'],
  ])
  const withDetails: PipelineEditorCatalog = {
    ...catalog,
    connections: catalog.connections.map((known) =>
      known.revisionId === hosted.revisionId
        ? {
            ...told,
            models: told.models.map((option) =>
              option.model === 'pensador'
                ? {
                    ...option,
                    details: details({
                      acceptsTemperature: false,
                      reasoning: 'always',
                      reasoningEfforts: ['high'],
                    }),
                  }
                : option
            ),
          }
        : known
    ),
  }

  test('gives up only what the model is known to refuse', () => {
    const thinker = withModel(config, 'llm', 'pensador', withDetails).llm
    expect(thinker).toMatchObject({ model: 'pensador', reasoningEffort: null })
    expect(refusesTemperature(thinker, withDetails)).toBe(true)
    // Nothing is known of these two: one was listed without details, the other typed.
    for (const model of ['calado', 'digitado']) {
      const { llm } = withModel(config, 'llm', model, withDetails)
      expect(llm).toEqual({ ...config.llm, model })
      expect(refusesTemperature(llm, withDetails)).toBe(false)
    }
  })

  test('offers the efforts of the model, and never one the protocol cannot send', () => {
    const effortsFor = (model: string) => effortsOf({ ...config.llm, model }, withDetails)
    expect(effortsFor('pensador')).toEqual(['high'])
    expect(effortsFor('calado')).toContain('low')
    expect(effortsOf({ ...config.llm, ...on(ollama), model: 'llama' }, catalog)).toEqual([])
  })

  test('the voice of a Piper model comes with it', () => {
    const next = withModel(config, 'tts', 'piper-pt_BR-cadu-medium', catalog)
    expect(next.tts).toMatchObject({ model: 'piper-pt_BR-cadu-medium', voice: 'cadu' })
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
