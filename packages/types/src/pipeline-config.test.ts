import { describe, expect, test } from 'bun:test'
import {
  type ModelDetails,
  type ModelOption,
  PIPELINE_ADAPTERS,
  type PipelineConnection,
  pipelineConnectionSchema,
} from './pipeline-adapters'
import {
  type PipelineCatalog,
  type PipelineConfigV2,
  pipelineConfigV2Schema,
  pipelineDifferences,
  storedPipelineConfigSchema,
  validatePipelineConfig,
} from './pipeline-config'

const V1 = {
  llmProvider: 'openrouter.ai',
  temperature: 0.4,
  reasoningEffort: null,
  embeddingModel: 'nomic-embed-text-v2-moe',
  retrievalTopK: 4,
  retrievalMinScore: 0.35,
  sttModel: 'whisper',
  sttLanguage: 'pt',
  ttsModel: 'piper',
  llmModel: 'llama',
  speechService: 'speaches',
  vadModel: 'silero',
} as const

const V2: PipelineConfigV2 = {
  schemaVersion: 2,
  vad: { adapterId: 'silero' },
  stt: {
    adapterId: 'speaches',
    connectionRevisionId: 'speech-r1',
    model: 'whisper',
    language: 'pt',
    mode: 'batch',
  },
  retrieval: {
    embeddings: { adapterId: 'ollama', connectionRevisionId: 'ollama-r1', model: 'nomic' },
    topK: 4,
    minScore: 0.35,
  },
  llm: {
    adapterId: 'openai-compatible',
    connectionRevisionId: 'hosted-r2',
    model: 'llama',
    temperature: 0.4,
    reasoningEffort: null,
  },
  tts: {
    adapterId: 'speaches',
    connectionRevisionId: 'speech-r1',
    model: 'piper',
    voice: 'alloy',
  },
}

const connection = (changes: Partial<PipelineConnection>): PipelineConnection => ({
  id: 'speech',
  revisionId: 'speech-r1',
  name: 'Fala',
  source: 'environment',
  adapterId: 'speaches',
  stages: ['stt', 'tts'],
  endpoint: 'http://speaches:8000/v1',
  location: 'installation',
  credential: 'not_needed',
  enabled: true,
  reachability: 'not_verified',
  checkedAt: null,
  ...changes,
})

const SPEECH = connection({})
const OLLAMA = connection({
  id: 'ollama',
  revisionId: 'ollama-r1',
  adapterId: 'ollama',
  stages: ['llm', 'embeddings'],
})
const HOSTED = connection({
  id: 'hosted',
  revisionId: 'hosted-r2',
  adapterId: 'openai-compatible',
  stages: ['llm'],
  endpoint: 'https://llm.example/v1',
  location: 'external',
  credential: 'set',
})

const HOSTED_REF = { adapterId: 'openai-compatible', connectionRevisionId: 'hosted-r2' }

const model = (
  stage: ModelOption['stage'],
  id: string,
  connectionRevisionId: string,
  changes: Partial<ModelOption> = {}
): ModelOption => ({
  stage,
  model: id,
  connectionRevisionId,
  languages: null,
  modes: null,
  interimText: null,
  voices: null,
  sampleRateHz: null,
  ...changes,
})

const CATALOG: PipelineCatalog = {
  adapters: PIPELINE_ADAPTERS,
  connections: [SPEECH, OLLAMA, HOSTED],
  models: [
    model('stt', 'whisper', 'speech-r1'),
    model('tts', 'piper', 'speech-r1'),
    model('embeddings', 'nomic', 'ollama-r1'),
    model('llm', 'llama', 'hosted-r2'),
  ],
  indexedEmbeddingModel: 'nomic',
}

const issuesOf = (config: PipelineConfigV2, catalog: Partial<PipelineCatalog> = {}) =>
  validatePipelineConfig(config, { ...CATALOG, ...catalog }).map(
    ({ path, code, severity }) => `${severity} ${path} ${code}`
  )

describe('storedPipelineConfigSchema', () => {
  test('a configuration without a schema version is v1 and comes back as it was stored', () => {
    const stored = storedPipelineConfigSchema.parse(V1)
    expect(stored).toStrictEqual(V1)
    expect(stored.schemaVersion).toBeUndefined()
  })

  test('v1 fields under another schema version are not read as v1', () => {
    for (const schemaVersion of [1, 2, 3, null, '2']) {
      expect(storedPipelineConfigSchema.safeParse({ ...V1, schemaVersion }).success).toBe(false)
    }
  })

  test('a v2 configuration of a later format is refused, not cut down to what is known', () => {
    expect(storedPipelineConfigSchema.safeParse({ ...V2, schemaVersion: 3 }).success).toBe(false)
    expect(storedPipelineConfigSchema.safeParse({ ...V2, avatar: {} }).success).toBe(false)
  })
})

describe('pipelineDifferences', () => {
  test('finds none between equal configurations, whatever the order of their keys', () => {
    const { stt, ...rest } = V2
    const reordered = { ...rest, stt: Object.fromEntries(Object.entries(stt).reverse()) }
    expect(pipelineDifferences(V2, reordered)).toEqual([])
  })

  test('a setting that was not reported is a difference, and not the same as a null one', () => {
    const llm = { ...V2.llm, reasoningEffort: undefined }
    expect(pipelineDifferences(V2, { ...V2, llm })).toEqual(['llm.reasoningEffort'])
    expect(pipelineDifferences(V2.vad, undefined)).toEqual(['adapterId'])
  })

  test('so is one that was reported without being requested', () => {
    expect(pipelineDifferences(V2, { ...V2, tts: { ...V2.tts, speed: 1.2 } })).toEqual([
      'tts.speed',
    ])
  })

  test('the same model through another revision of the connection is a difference', () => {
    const llm = { ...V2.llm, connectionRevisionId: 'hosted-r3' }
    expect(pipelineDifferences(V2, { ...V2, llm })).toEqual(['llm.connectionRevisionId'])
  })

  test('a number and its text are not the same value', () => {
    expect(pipelineDifferences({ topK: 4 }, { topK: '4' })).toEqual(['topK'])
  })
})

describe('what a v2 configuration cannot hold', () => {
  test('an address or a key, in a field of its own', () => {
    for (const extra of [{ apiKey: 'sk-1' }, { baseUrl: 'https://api.example.com' }]) {
      const llm = { ...V2.llm, ...extra }
      expect(pipelineConfigV2Schema.safeParse({ ...V2, llm }).success).toBe(false)
    }
  })

  test('an address in place of a connection', () => {
    const llm = { ...V2.llm, connectionRevisionId: 'https://user:key@api.example.com' }
    expect(pipelineConfigV2Schema.safeParse({ ...V2, llm }).success).toBe(false)
  })
})

describe('pipelineConnectionSchema', () => {
  test('refuses an endpoint that carries a credential, and drops any secret beside it', () => {
    for (const endpoint of [
      'https://user:key@api.example.com/v1',
      'https://api.example.com/v1?key=abc',
      'https://api.example.com/v1#abc',
      'file:///etc/passwd',
    ]) {
      expect(pipelineConnectionSchema.safeParse({ ...HOSTED, endpoint }).success).toBe(false)
    }
    expect(pipelineConnectionSchema.parse({ ...HOSTED, apiKey: 'sk-1' })).toStrictEqual(HOSTED)
  })
})

describe('validatePipelineConfig', () => {
  test('finds nothing in a configuration this installation can run', () => {
    expect(issuesOf(V2)).toEqual([])
  })

  test('names the stage whose adapter does not exist or does another job', () => {
    expect(issuesOf({ ...V2, stt: { ...V2.stt, adapterId: 'outro' } })).toEqual([
      'error stt.adapterId adapter_unknown',
    ])
    expect(issuesOf({ ...V2, vad: { adapterId: 'speaches' } })).toEqual([
      'error vad.adapterId adapter_wrong_stage',
    ])
  })

  test('names the connection that is missing, of another protocol, or for other stages', () => {
    const using = (connectionRevisionId: string) => ({
      ...V2,
      llm: { ...V2.llm, connectionRevisionId },
    })
    const path = 'error llm.connectionRevisionId'
    expect(issuesOf(using('hosted-r1'))).toEqual([`${path} connection_unknown`])
    expect(issuesOf(using('ollama-r1'))).toEqual([`${path} connection_wrong_adapter`])
    const embeddingsOnly = { ...OLLAMA, stages: ['embeddings' as const] }
    expect(
      issuesOf(
        { ...V2, llm: { ...V2.llm, adapterId: 'ollama', connectionRevisionId: 'ollama-r1' } },
        { connections: [SPEECH, embeddingsOnly, HOSTED] }
      )
    ).toEqual([`${path} connection_wrong_stage`])
  })

  test('tells a disabled connection from one without its credential', () => {
    const path = 'error llm.connectionRevisionId'
    const having = (changes: Partial<PipelineConnection>) =>
      issuesOf(V2, { connections: [SPEECH, OLLAMA, { ...HOSTED, ...changes }] })
    expect(having({ enabled: false })).toEqual([`${path} connection_disabled`])
    expect(having({ credential: 'missing' })).toEqual([`${path} credential_missing`])
  })

  test('a connection that does not answer is not an invalid configuration', () => {
    const down = { ...HOSTED, reachability: 'unreachable' as const }
    expect(issuesOf(V2, { connections: [SPEECH, OLLAMA, down] })).toEqual([])
  })

  test('refuses streaming where the adapter only transcribes finished speech', () => {
    expect(issuesOf({ ...V2, stt: { ...V2.stt, mode: 'streaming' } })).toEqual([
      'error stt.mode mode_unsupported',
    ])
  })

  test('a model can narrow what its adapter does, never widen it', () => {
    const withStt = (changes: Partial<ModelOption>) => ({
      models: [...CATALOG.models.slice(1), model('stt', 'whisper', 'speech-r1', changes)],
    })
    const streaming = { ...V2, stt: { ...V2.stt, mode: 'streaming' as const } }
    expect(issuesOf(streaming, withStt({ modes: ['batch', 'streaming'] }))).toEqual([
      'error stt.mode mode_unsupported',
    ])
    expect(issuesOf(V2, withStt({ languages: ['en'] }))).toEqual([
      'error stt.language language_unsupported',
    ])
  })

  test('a language with its region is served by the language alone', () => {
    const models = [
      ...CATALOG.models.slice(1),
      model('stt', 'whisper', 'speech-r1', { languages: ['pt'] }),
    ]
    expect(issuesOf({ ...V2, stt: { ...V2.stt, language: 'pt-BR' } }, { models })).toEqual([])
  })

  test('refuses a reasoning setting the adapter would drop in silence', () => {
    const llm = {
      ...V2.llm,
      adapterId: 'ollama',
      connectionRevisionId: 'ollama-r1',
      reasoningEffort: 'minimal' as const,
    }
    const models = [...CATALOG.models, model('llm', 'llama', 'ollama-r1')]
    expect(issuesOf({ ...V2, llm }, { models })).toEqual([
      'error llm.reasoningEffort reasoning_unsupported',
    ])
  })

  describe('what the service says of the LLM', () => {
    const having = (
      details: Partial<ModelDetails> | undefined,
      llm: Partial<typeof V2.llm> = {}
    ): string[] =>
      issuesOf(
        { ...V2, llm: { ...V2.llm, temperature: null, reasoningEffort: null, ...llm } },
        {
          models: [
            ...CATALOG.models.slice(0, 3),
            model('llm', 'llama', 'hosted-r2', {
              details: details && {
                name: null,
                contextTokens: null,
                pricePerMillionTokens: null,
                acceptsTemperature: null,
                reasoning: null,
                reasoningEfforts: null,
                retiresOn: null,
                ...details,
              },
            }),
          ],
        }
      )

    test('warns of a temperature that would be recorded and never used', () => {
      const warning = ['warning llm.temperature temperature_unsupported']
      expect(having({ acceptsTemperature: false }, { temperature: 0.4 })).toEqual(warning)
      expect(having({ acceptsTemperature: false }, { temperature: 0 })).toEqual(warning)
      expect(having({ acceptsTemperature: false })).toEqual([])
      expect(having({ acceptsTemperature: null }, { temperature: 0.4 })).toEqual([])
    })

    test('warns of the silence of a model that reasons, unless it was told not to', () => {
      const warning = ['warning llm.reasoningEffort reasons_first']
      expect(having({ reasoning: 'by_default' })).toEqual(warning)
      expect(having({ reasoning: 'by_default' }, { reasoningEffort: 'none' })).toEqual([])
      expect(having({ reasoning: 'always' }, { reasoningEffort: 'low' })).toEqual(warning)
      expect(having({ reasoning: 'when_asked' })).toEqual([])
      expect(having({ reasoning: 'optional' })).toEqual([])
    })

    test('warns of an effort the model does not have, and not when nobody knows', () => {
      const low = { reasoningEffort: 'low' as const }
      expect(having({ reasoningEfforts: ['high'] }, low)).toEqual([
        'warning llm.reasoningEffort effort_unsupported',
      ])
      expect(having({ reasoningEfforts: ['low'] }, low)).toEqual([])
      expect(having({ reasoningEfforts: null }, low)).toEqual([])
      expect(having(undefined, low)).toEqual([])
    })
  })

  describe('who runs the model on OpenRouter', () => {
    const at = (endpoint: string): PipelineCatalog => ({
      ...CATALOG,
      connections: CATALOG.connections.map((known) =>
        known.revisionId === V2.llm.connectionRevisionId ? { ...known, endpoint } : known
      ),
    })
    const issuesOf = (provider: string | undefined, endpoint: string) =>
      validatePipelineConfig({ ...V2, llm: { ...V2.llm, provider } }, at(endpoint))
        .filter(({ path }) => path === 'llm.provider')
        .map(({ code, severity }) => `${code} ${severity}`)

    test('warns while each answer may come from another one', () => {
      expect(issuesOf(undefined, 'https://openrouter.ai/api/v1')).toEqual([
        'provider_not_chosen warning',
      ])
      expect(issuesOf('deepinfra/fp8', 'https://openrouter.ai/api/v1')).toEqual([])
    })

    test('refuses a choice that another service would ignore, whatever its name looks like', () => {
      expect(issuesOf('groq', 'https://api.groq.com/openai/v1')).toEqual([
        'provider_unsupported error',
      ])
      expect(issuesOf('groq', 'https://openrouter.ai.example.com/v1')).toEqual([
        'provider_unsupported error',
      ])
      expect(issuesOf(undefined, 'https://api.groq.com/openai/v1')).toEqual([])
    })

    test('is one name, never an address', () => {
      for (const provider of ['', 'https://x.example', '../key', 'a//b', 'a b']) {
        const config = { ...V2, llm: { ...V2.llm, provider } }
        expect(pipelineConfigV2Schema.safeParse(config).success).toBe(false)
      }
    })
  })

  test('only accepts the embedding model the material is indexed with', () => {
    expect(issuesOf(V2, { indexedEmbeddingModel: 'outro' })).toEqual([
      'error retrieval.embeddings.model embedding_model_not_indexed',
    ])
  })

  test('a model typed by hand is a warning, also when it exists in another connection', () => {
    const models = [...CATALOG.models.slice(0, 3), model('llm', 'llama', 'ollama-r1')]
    expect(issuesOf(V2, { models })).toEqual(['warning llm.model model_unverified'])
  })

  test('refuses a voice that the model does not have', () => {
    const withTts = (changes: Partial<ModelOption>) => ({
      models: [
        ...CATALOG.models.filter(({ stage }) => stage !== 'tts'),
        model('tts', 'piper', 'speech-r1', changes),
      ],
    })
    expect(issuesOf(V2, withTts({ sampleRateHz: 22_050 }))).toEqual([])
    expect(issuesOf(V2, withTts({ voices: ['faber'] }))).toEqual([
      'error tts.voice voice_unsupported',
    ])
  })

  test('a cloud service may take a voice it does not list, so there it is a warning', () => {
    const speaking = connection({ ...HOSTED, stages: ['llm', 'tts'] })
    const spoken = { ...V2, tts: { ...V2.tts, ...HOSTED_REF, model: 'voz', voice: 'minha' } }
    const listed = model('tts', 'voz', 'hosted-r2', { voices: ['pt-BR-Luana'] })
    expect(
      issuesOf(spoken, {
        connections: [SPEECH, OLLAMA, speaking],
        models: [...CATALOG.models, listed],
      })
    ).toEqual(['warning tts.voice voice_unverified'])
  })

  test('reports every stage at once, in the order the call runs them', () => {
    const broken = {
      ...V2,
      stt: { ...V2.stt, mode: 'streaming' as const },
      llm: { ...V2.llm, connectionRevisionId: 'x' },
    }
    expect(issuesOf(broken, { indexedEmbeddingModel: 'outro' })).toEqual([
      'error stt.mode mode_unsupported',
      'error retrieval.embeddings.model embedding_model_not_indexed',
      'error llm.connectionRevisionId connection_unknown',
    ])
  })

  describe('the voice of an ElevenLabs account', () => {
    const VOICE = {
      id: 'voz1',
      name: 'Ana',
      description: null,
      gender: null,
      age: null,
      accent: null,
      languages: null,
    }
    const speakingWith = (
      voice: string,
      {
        voices = [VOICE],
        languages = ['pt'],
      }: Partial<{ voices: never[] | (typeof VOICE)[] | null; languages: string[] | null }> = {},
      tts: Partial<PipelineConfigV2['tts']> = {}
    ) =>
      issuesOf(
        {
          ...V2,
          tts: {
            adapterId: 'elevenlabs',
            connectionRevisionId: 'el-r1',
            model: 'flash',
            voice,
            ...tts,
          },
        },
        {
          connections: [
            ...CATALOG.connections,
            {
              ...connection({
                id: 'el',
                revisionId: 'el-r1',
                adapterId: 'elevenlabs',
                endpoint: 'https://api.elevenlabs.io',
                credential: 'set',
              }),
              voices,
            },
          ],
          models: [...CATALOG.models, model('tts', 'flash', 'el-r1', { languages })],
        }
      )

    test('one that was not listed is a warning, unless nothing could be listed', () => {
      expect(speakingWith('voz1')).toEqual([])
      expect(speakingWith('voz2')).toEqual(['warning tts.voice voice_unverified'])
      // The key may not list voices, or the connection was tested before they were asked for.
      expect(speakingWith('voz2', { voices: [] })).toEqual([])
      expect(speakingWith('voz2', { voices: null })).toEqual([])
    })

    test('what could not be the code of a voice is an error', () => {
      for (const voice of ['Ana Maria', '../../v1/models', 'voz1/stream?x=']) {
        expect(speakingWith(voice, { voices: null })).toEqual(['error tts.voice voice_unsupported'])
      }
    })

    test('a model that does not speak the language of the call is a warning', () => {
      expect(speakingWith('voz1', { languages: ['en'] })).toEqual([
        'warning tts.model speech_language_unsupported',
      ])
      expect(speakingWith('voz1', { languages: ['pt-BR'] })).toEqual([])
      expect(speakingWith('voz1', { languages: null })).toEqual([])
    })

    test('it cannot be asked for a sample rate that it would ignore', () => {
      expect(speakingWith('voz1', {}, { sampleRateHz: 24_000 })).toEqual([
        'error tts.sampleRateHz sample_rate_unsupported',
      ])
    })
  })

  test('a voice played far from the rate it was recorded at is a warning; the one in use is not', () => {
    const recordedAt = (sampleRateHz: number | null, asked?: 24_000) =>
      issuesOf(
        { ...V2, tts: { ...V2.tts, ...(asked ? { sampleRateHz: asked } : {}) } },
        {
          models: CATALOG.models.map((option) =>
            option.stage === 'tts' ? { ...option, sampleRateHz } : option
          ),
        }
      )
    expect(recordedAt(16_000)).toEqual(['warning tts.sampleRateHz speech_rate_changed'])
    expect(recordedAt(16_000, 24_000)).toEqual([])
    for (const rate of [22_050, 24_000, null]) expect(recordedAt(rate)).toEqual([])
  })
})
