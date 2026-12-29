import { describe, expect, test } from 'bun:test'
import {
  type Connection,
  environmentConnections,
  type ModelDetails,
  type PipelineConfigV2,
  type PipelineConnection,
  type PipelineEditorCatalog,
} from '@monibot/types'
import {
  checkConfig,
  connectionOptions,
  effortsOf,
  refusesTemperature,
  servicesOf,
  withConnection,
  withModel,
} from './pipeline-editor'
import { summarize } from './pipelines'

const [speaches, ollama] = environmentConnections({
  ollamaUrl: 'http://ollama:11434',
  speachesUrl: 'http://speaches:8000',
})
if (!speaches || !ollama) throw new Error('The environment has two connections')
const hosted: PipelineConnection = {
  ...ollama,
  id: 'grande',
  revisionId: 'grande-1',
  name: 'llm.example',
  source: 'managed',
  adapterId: 'openai-compatible',
  stages: ['llm'],
  endpoint: 'https://llm.example/v1',
  location: 'external',
  credential: 'set',
}

const connection = (
  base: Omit<Connection, 'revision' | 'problem' | 'credentialProved' | 'models' | 'voices'>,
  models: [stage: Connection['stages'][number], model: string][]
): Connection => ({
  ...base,
  revision: null,
  problem: null,
  credentialProved: null,
  voices: null,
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

/** What a test of the connection found before the efforts were asked for. */
const answersAtOnce = (known: Connection): Connection => ({
  ...known,
  models: known.models.map((option) =>
    option.stage === 'llm' ? { ...option, details: details({ reasoning: 'never' }) } : option
  ),
})

const old = { ...hosted, id: 'antiga', name: 'Antiga', revisionId: 'antiga-1' }
const catalog: PipelineEditorCatalog = {
  connections: [
    connection(speaches, [
      ['stt', 'whisper'],
      ['tts', 'piper-pt_BR-faber-medium'],
    ]),
    answersAtOnce(
      connection(ollama, [
        ['llm', 'llama'],
        ['embeddings', 'nomic'],
      ])
    ),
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

    // And the model, in a connection that has both: also one that it did not list.
    const after = withModel(next, 'stt', 'scribe_v4', withLive)
    expect(after.stt.mode).toBe('batch')
    expect(checkConfig(after, withLive).map(({ code }) => code)).toEqual(['model_unverified'])
    expect(withModel(after, 'stt', 'scribe_v2_realtime', withLive).stt).toEqual(next.stt)
    const mixed = { ...after, stt: { ...after.stt, mode: 'streaming' as const } }
    expect(checkConfig(mixed, withLive).map(({ code }) => code)).toContain('mode_unsupported')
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
    const ollamaEfforts = (model: string) =>
      effortsOf({ ...config.llm, ...on(ollama), model }, catalog)
    expect(ollamaEfforts('llama')).toEqual([])
    expect(ollamaEfforts('digitado')).toEqual(['none', 'low', 'medium', 'high'])
  })

  test('the voice of a Piper model comes with it', () => {
    const next = withModel(config, 'tts', 'piper-pt_BR-cadu-medium', catalog)
    expect(next.tts).toMatchObject({ model: 'piper-pt_BR-cadu-medium', voice: 'cadu' })
  })
})

describe('the voice', () => {
  const account = {
    ...connection({ ...hosted, id: 'el', revisionId: 'el-1', adapterId: 'elevenlabs' }, [
      ['tts', 'flash'],
      ['tts', 'v3'],
    ]),
    stages: ['stt' as const, 'tts' as const],
    voices: ['voz1', 'voz2'].map((id) => ({
      id,
      name: `Voz ${id}`,
      description: null,
      gender: null,
      age: null,
      accent: null,
      languages: null,
    })),
  }
  const local = connection(speaches, [
    ['tts', 'kokoro'],
    ['tts', 'uma-voz'],
    ['tts', 'sem-lista'],
    ['tts', 'piper-pt_BR-edresson-low'],
    ['tts', 'piper-pt_BR-faber-medium'],
  ])
  const VOICES: Record<string, string[]> = { kokoro: ['af', 'pf'], 'uma-voz': ['zé'] }
  const RATES: Record<string, number> = {
    'piper-pt_BR-edresson-low': 16_000,
    'piper-pt_BR-faber-medium': 22_050,
  }
  const speaking: PipelineEditorCatalog = {
    ...catalog,
    connections: [
      account,
      {
        ...local,
        models: local.models.map((option) => ({
          ...option,
          voices: VOICES[option.model] ?? null,
          sampleRateHz: RATES[option.model] ?? null,
        })),
      },
    ],
  }
  const inAccount = withModel(
    withConnection(config, 'tts', 'el-1', speaking),
    'tts',
    'flash',
    speaking
  )

  test('one from another service is never sent to an account: it is asked for', () => {
    expect(inAccount.tts).toMatchObject({ adapterId: 'elevenlabs', model: 'flash', voice: '' })
    expect(withConnection(inAccount, 'tts', speaches.revisionId, speaking).tts.voice).not.toBe(
      'faber'
    )
  })

  test('one of the account stays with another of its models, listed or not', () => {
    for (const voice of ['voz2', 'fora-da-lista']) {
      const chosen = { ...inAccount, tts: { ...inAccount.tts, voice } }
      expect(withModel(chosen, 'tts', 'v3', speaking).tts).toMatchObject({ model: 'v3', voice })
    }
  })

  test('a model with its own list keeps only what is in it', () => {
    const voiceWith = (model: string, voice = 'faber') =>
      withModel({ ...config, tts: { ...config.tts, voice } }, 'tts', model, speaking).tts.voice
    expect(voiceWith('kokoro', 'pf')).toBe('pf')
    expect(voiceWith('kokoro')).toBe('')
    expect(voiceWith('uma-voz')).toBe('zé')
    expect(voiceWith('sem-lista')).toBe('alloy')
  })

  test('only a model recorded far from 24,000 Hz is converted, and Faber stays as it was', () => {
    const slow = withModel(config, 'tts', 'piper-pt_BR-edresson-low', speaking)
    expect(slow.tts.sampleRateHz).toBe(24_000)
    const faber = withModel(slow, 'tts', 'piper-pt_BR-faber-medium', speaking)
    expect(JSON.stringify(faber.tts)).toBe(JSON.stringify(config.tts))
    expect(withConnection(slow, 'tts', 'el-1', speaking).tts.sampleRateHz).toBeUndefined()
  })

  test('is shown by its name, and by its code when the name is not known', () => {
    const services = servicesOf(speaking)
    const shown = (voice: string) =>
      summarize({ config: { ...inAccount, tts: { ...inAccount.tts, voice } }, services }).tts.voice
    expect(shown('voz1')).toBe('flash · voz Voz voz1')
    expect(shown('fora')).toBe('flash · voz fora')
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
    expect(labelOf('env-hosted-llm-16f0')).toBe('Serviço do .env (não é mais usado)')
  })
})
