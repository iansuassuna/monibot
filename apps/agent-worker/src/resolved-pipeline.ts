import {
  createPinnedConnect,
  createPinnedFetch,
  type PinnedConnect,
  type PinnedFetch,
  type TrustedEndpoints,
} from '@monibot/outbound'
import {
  elevenLabsSttMode,
  environmentConnections,
  type HostedLlm,
  isOpenRouter,
  type PipelineConfigV2,
  pipelineDifferences,
  type SessionConnections,
  type WorkerPipelineConfigV2,
  workerConnectionsOf,
} from '@monibot/types'
import type { WorkerEnv } from './env'
import { hidingErrorDetails } from './provider-fetch'
import type { ModelSettings, SttSettings, TtsSettings } from './resolved-inference'

/** This worker cannot run the pipeline as it was published. Names settings, never their values. */
export class PipelineRefusedError extends Error {
  constructor(readonly settings: string[]) {
    super(`This worker does not run the pipeline: ${settings.join(', ')}`)
    this.name = 'PipelineRefusedError'
  }
}

export interface PipelineSources {
  env: Pick<WorkerEnv, 'SPEACHES_BASE_URL' | 'OLLAMA_BASE_URL'>
  hosted: HostedLlm | undefined
  trusted: TrustedEndpoints
  /** Asks the API for this session's connections. Not called when the environment has them all. */
  fetchConnections: () => Promise<SessionConnections>
}

/** The settings hold keys: only `config` may be compared, logged or recorded. */
export interface ResolvedPipeline {
  config: WorkerPipelineConfigV2
  settings: ModelSettings
}

interface Service {
  revisionId: string
  adapterId: string
  endpoint: string
  apiKey: string
  isHosted: boolean
  /** Unset for the environment's own, which whoever deploys answers for. */
  fetch?: PinnedFetch
  connect?: PinnedConnect
}

/** Clients demand a key even where the service has none. */
const NO_KEY = 'local'

/** `/v1` is part of the protocol at the root of these servers; in the others it is in the address. */
const baseUrlOf = ({ adapterId, endpoint }: Service) =>
  adapterId === 'openai-compatible' ? endpoint : `${endpoint}/v1`

/**
 * Turns a published pipeline into the settings of its clients. The configuration to record is read
 * back from those settings and must equal the one requested: a setting this code does not honor
 * refuses the session instead of being ignored. No other service ever takes the place of one.
 */
export async function resolvePipeline(
  requested: PipelineConfigV2,
  { env, hosted, trusted, fetchConnections }: PipelineSources
): Promise<ResolvedPipeline> {
  const own = environmentConnections({
    ollamaUrl: env.OLLAMA_BASE_URL,
    speachesUrl: env.SPEACHES_BASE_URL,
    hosted,
  }).map(({ id, revisionId, adapterId, endpoint, location }): Service => {
    const isHosted = location === 'external'
    const apiKey = id === 'env-hosted-llm' ? (hosted?.apiKey ?? NO_KEY) : NO_KEY
    return { revisionId, adapterId, endpoint, apiKey, isHosted }
  })
  const isOwn = (id: string) => own.some(({ revisionId }) => revisionId === id)
  const managed = workerConnectionsOf(requested).every(isOwn)
    ? []
    : (await fetchConnections()).connections.map(
        ({ revisionId, adapterId, endpoint, credential }): Service => ({
          revisionId,
          adapterId,
          endpoint: endpoint.replace(/\/+$/, ''),
          apiKey: credential ?? NO_KEY,
          isHosted: true,
          fetch: hidingErrorDetails(createPinnedFetch({ trusted })),
          connect: createPinnedConnect({ trusted }),
        })
      )

  const services = [...own, ...managed]
  const serviceOf = (stage: 'stt' | 'llm' | 'tts', adapters: string[]) => {
    const { connectionRevisionId } = requested[stage]
    const service = services.find(({ revisionId }) => revisionId === connectionRevisionId)
    if (!service) throw new PipelineRefusedError([`${stage}.connectionRevisionId`])
    if (!adapters.includes(service.adapterId)) {
      throw new PipelineRefusedError([`${stage}.adapterId`])
    }
    return service
  }
  const stt = serviceOf('stt', ['speaches', 'openai-compatible', 'elevenlabs'])
  const llm = serviceOf('llm', ['ollama', 'openai-compatible'])
  const tts = serviceOf('tts', ['speaches', 'openai-compatible', 'elevenlabs'])
  const clientOf = (service: Service) => ({
    baseURL: baseUrlOf(service),
    apiKey: service.apiKey,
    ...(service.fetch ? { fetch: service.fetch } : {}),
  })

  const sttSettings = (): SttSettings => {
    const { model, language } = requested.stt
    if (stt.adapterId === 'speaches' || stt.adapterId === 'openai-compatible') {
      return { adapterId: stt.adapterId, mode: 'batch', ...clientOf(stt), model, language }
    }
    const { endpoint, apiKey, fetch, connect } = stt
    // The environment has no connection of this kind.
    if (!fetch || !connect) throw new PipelineRefusedError(['stt.connectionRevisionId'])
    const account = { adapterId: 'elevenlabs', endpoint, apiKey, model, language } as const
    const mode = elevenLabsSttMode(model)
    return mode === 'batch' ? { ...account, mode, fetch } : { ...account, mode, connect }
  }

  const ttsSettings = (): TtsSettings => {
    const { model, voice, sampleRateHz } = requested.tts
    if (tts.adapterId === 'speaches') {
      const rate = sampleRateHz === undefined ? {} : { sampleRateHz }
      return { adapterId: 'speaches', ...clientOf(tts), model, voice, ...rate }
    }
    if (tts.adapterId === 'openai-compatible') {
      return { adapterId: 'openai-compatible', ...clientOf(tts), model, voice }
    }
    const { endpoint, apiKey, fetch } = tts
    // The environment has no connection of this kind.
    if (!fetch) throw new PipelineRefusedError(['tts.connectionRevisionId'])
    return { adapterId: 'elevenlabs', endpoint, apiKey, fetch, model, voice }
  }

  const settings: ModelSettings = {
    stt: sttSettings(),
    llm: {
      adapterId: llm.adapterId === 'ollama' ? 'ollama' : 'openai-compatible',
      ...clientOf(llm),
      model: requested.llm.model,
      temperature: requested.llm.temperature,
      reasoningEffort: requested.llm.reasoningEffort,
      // Anywhere else it would be ignored: left out, it refuses the session below.
      ...(requested.llm.provider && isOpenRouter(llm.endpoint)
        ? { provider: requested.llm.provider }
        : {}),
      isHosted: llm.isHosted,
      sendsExactly: true,
    },
    tts: ttsSettings(),
    retrieval: { topK: requested.retrieval.topK, minScore: requested.retrieval.minScore },
  }

  const on = ({ adapterId, revisionId }: Service) => ({
    adapterId,
    connectionRevisionId: revisionId,
  })
  const config: WorkerPipelineConfigV2 = {
    schemaVersion: 2,
    vad: { adapterId: 'silero' },
    stt: {
      ...on(stt),
      model: settings.stt.model,
      language: settings.stt.language,
      mode: settings.stt.mode,
    },
    retrieval: settings.retrieval,
    llm: {
      ...on(llm),
      model: settings.llm.model,
      temperature: settings.llm.temperature,
      reasoningEffort: settings.llm.reasoningEffort,
      ...(settings.llm.provider ? { provider: settings.llm.provider } : {}),
    },
    tts: {
      ...on(tts),
      model: settings.tts.model,
      voice: settings.tts.voice,
      // One that only Speaches takes: left out, it refuses the session below.
      ...(settings.tts.adapterId === 'speaches' && settings.tts.sampleRateHz !== undefined
        ? { sampleRateHz: settings.tts.sampleRateHz }
        : {}),
    },
  }
  // The API embeds the question, and answers for that part.
  const differences = pipelineDifferences(requested, config).filter(
    (path) => !path.startsWith('retrieval.embeddings.')
  )
  if (differences.length > 0) throw new PipelineRefusedError(differences)
  return { config, settings }
}
