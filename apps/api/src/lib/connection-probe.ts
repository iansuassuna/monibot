import {
  EndpointRefusedError,
  type PinnedConnect,
  type PinnedFetch,
  SocketFailedError,
} from '@monibot/outbound'
import {
  type Connection,
  type ConnectionProblem,
  ELEVENLABS_STT_MODELS,
  isOpenRouter,
  LLM_REASONING_EFFORTS,
  type ModelDetails,
  type ModelOption,
  modelDetailsSchema,
  modelOptionSchema,
  type ReasoningMode,
} from '@monibot/types'
import { z } from 'zod'
import { modelByName, OPENROUTER_AUDIO_LISTS, readAudioList } from './audio-models'
import {
  ElevenLabsRefusal,
  listSpeechModels,
  listVoices,
  tryLiveTranscription,
  tryToSpeak,
  tryToTranscribe,
} from './elevenlabs'
import { readThinking } from './ollama-thinking'
import { lenient, readBounded } from './service-answer'

const PROBE_TIMEOUT_MS = 10_000
const MAX_MODELS = 2000

type DiscoveredModel = Omit<ModelOption, 'connectionRevisionId'>

export type ProbeResult = Pick<
  Connection,
  'reachability' | 'problem' | 'credentialProved' | 'voices'
> & {
  models: DiscoveredModel[]
}

const discovered = (
  stage: ModelOption['stage'],
  model: string,
  known: Partial<DiscoveredModel> = {}
): DiscoveredModel => ({
  stage,
  model,
  languages: null,
  modes: null,
  interimText: null,
  voices: null,
  sampleRateHz: null,
  ...known,
})

/** Nothing at all is said by leaving the details out: `null` in each would only take up room. */
function withDetails(told: Partial<ModelDetails>): Pick<DiscoveredModel, 'details'> {
  if (!Object.values(told).some((value) => value != null)) return {}
  return {
    details: {
      name: null,
      contextTokens: null,
      pricePerMillionTokens: null,
      acceptsTemperature: null,
      reasoning: null,
      reasoningEfforts: null,
      retiresOn: null,
      ...told,
    },
  }
}

const {
  name: nameSchema,
  contextTokens: tokensSchema,
  retiresOn: dateSchema,
} = modelDetailsSchema.shape

/** Rounded, because 0.00000002 dollars per token times a million is 0.019999999999999997. */
const perMillion = (price: number) => Number((price * 1_000_000).toPrecision(6))

/** In US dollars per token, as text. OpenRouter's routers have -1: it depends on each answer. */
const tokenPriceSchema = z.string().min(1).transform(Number).pipe(z.number().nonnegative())
export const tokenPricesSchema = z
  .object({ prompt: tokenPriceSchema, completion: tokenPriceSchema })
  .transform(({ prompt, completion }) => ({
    input: perMillion(prompt),
    output: perMillion(completion),
  }))

/** The extra fields are OpenRouter's, except `context_window`, which is Groq's. */
const openAiListSchema = z.object({
  data: z.array(
    z.object({
      id: z.string().min(1),
      name: lenient(nameSchema),
      context_length: lenient(tokensSchema),
      context_window: lenient(tokensSchema),
      pricing: lenient(tokenPricesSchema),
      /** An empty list says nothing: every model accepts something. */
      supported_parameters: lenient(z.array(z.string()).min(1)),
      reasoning: lenient(
        z.object({
          mandatory: z.boolean().nullish(),
          default_enabled: z.boolean().nullish(),
          supported_efforts: z.array(z.string()).nullish(),
        })
      ),
      expiration_date: lenient(dateSchema),
    })
  ),
})
type OpenAiListing = z.infer<typeof openAiListSchema>['data'][number]

function reasoningOf({
  reasoning,
  supported_parameters: parameters,
}: OpenAiListing): Pick<ModelDetails, 'reasoning' | 'reasoningEfforts'> {
  if (!reasoning) {
    if (!parameters) return { reasoning: null, reasoningEfforts: null }
    return parameters.includes('reasoning')
      ? { reasoning: 'optional', reasoningEfforts: null }
      : { reasoning: 'never', reasoningEfforts: [] }
  }
  const { mandatory, default_enabled: isDefault, supported_efforts: efforts } = reasoning
  const byItself: ReasoningMode =
    isDefault == null ? 'optional' : isDefault ? 'by_default' : 'when_asked'
  return {
    reasoning: mandatory ? 'always' : byItself,
    reasoningEfforts: efforts
      ? LLM_REASONING_EFFORTS.filter((effort) => efforts.includes(effort))
      : null,
  }
}

function openAiDetails(listing: OpenAiListing): Pick<DiscoveredModel, 'details'> {
  const { pricing, supported_parameters: parameters } = listing
  return withDetails({
    name: listing.name ?? null,
    contextTokens: listing.context_length ?? listing.context_window ?? null,
    pricePerMillionTokens: pricing ?? null,
    acceptsTemperature: parameters ? parameters.includes('temperature') : null,
    ...reasoningOf(listing),
    retiresOn: listing.expiration_date ?? null,
  })
}

const speachesListSchema = z.object({
  data: z.array(
    z.object({
      id: z.string().min(1),
      task: z.string().optional(),
      language: modelOptionSchema.shape.languages.optional(),
      sample_rate: modelOptionSchema.shape.sampleRateHz.optional(),
      voices: z.array(z.object({ name: z.string().min(1) })).nullish(),
    })
  ),
})

const ollamaListSchema = z.object({
  models: z.array(
    z.object({
      name: z.string().min(1),
      details: z
        .object({
          families: z.array(z.string()).nullish(),
          context_length: lenient(tokensSchema),
        })
        .nullish(),
      /** Absent in older versions. */
      capabilities: lenient(z.array(z.string())),
    })
  ),
})
type OllamaListing = z.infer<typeof ollamaListSchema>['models'][number]

function ollamaStage({ capabilities, details }: OllamaListing): 'embeddings' | 'llm' | undefined {
  if (!capabilities) {
    return details?.families?.some((family) => family.includes('bert')) ? 'embeddings' : 'llm'
  }
  if (capabilities.includes('embedding')) return 'embeddings'
  return capabilities.includes('completion') ? 'llm' : undefined
}

/** Where each protocol lists its models, and how to read the list. */
const LISTS: Record<
  string,
  { path: string; read: (body: unknown, endpoint: string) => DiscoveredModel[] }
> = {
  'openai-compatible': {
    path: '/models',
    read: (body, endpoint) => {
      const { data } = openAiListSchema.parse(body)
      // Only what writes: it lists the others apart.
      if (isOpenRouter(endpoint)) {
        return data.map((listing) => discovered('llm', listing.id, openAiDetails(listing)))
      }
      return data.flatMap((listing) => {
        const known = modelByName(endpoint, listing.id)
        if (!known) return []
        const { stage, retiresOn } = known
        if (stage === 'llm') return [discovered(stage, listing.id, openAiDetails(listing))]
        return [
          discovered(stage, listing.id, withDetails({ name: listing.name ?? null, retiresOn })),
        ]
      })
    },
  },
  speaches: {
    path: '/v1/models',
    read: (body) =>
      speachesListSchema.parse(body).data.flatMap(({ id, task, language, sample_rate, voices }) => {
        if (task === 'automatic-speech-recognition') {
          return [discovered('stt', id, { languages: language ?? null })]
        }
        if (task !== 'text-to-speech') return []
        return [
          discovered('tts', id, {
            voices: voices?.length ? voices.map(({ name }) => name) : null,
            sampleRateHz: sample_rate ?? null,
          }),
        ]
      }),
  },
  ollama: {
    path: '/api/tags',
    read: (body) =>
      ollamaListSchema.parse(body).models.flatMap((listing) => {
        const stage = ollamaStage(listing)
        if (!stage) return []
        const told = withDetails({
          contextTokens: listing.details?.context_length ?? null,
          ...(stage === 'llm' &&
            listing.capabilities &&
            // Asked for an effort, a model that does not reason refuses the question.
            (listing.capabilities.includes('thinking')
              ? { reasoning: 'by_default' }
              : { reasoning: 'never', reasoningEfforts: [] })),
        })
        // It lists a model installed without a tag as `name:latest`.
        return [discovered(stage, listing.name.replace(/:latest$/, ''), told)]
      }),
  },
}

export function problemOfFailure(error: unknown): ConnectionProblem {
  if (error instanceof EndpointRefusedError) return error.reason
  if (error instanceof SocketFailedError && error.code === 'NOT_A_SOCKET') return 'bad_response'
  const { name, code } = error as { name?: unknown; code?: unknown }
  if (name === 'TimeoutError') return 'timeout'
  return /CERT|SSL|TLS/i.test(String(code)) ? 'certificate' : 'unreachable'
}

function problemOfStatus(status: number): ConnectionProblem | null {
  if (status >= 200 && status < 300) return null
  if (status === 401 || status === 403) return 'unauthorized'
  return status === 404 || status === 405 ? 'wrong_path' : 'bad_status'
}

interface ProbeTarget {
  adapterId: string
  endpoint: string
  credential: string | undefined
  fetch: PinnedFetch
  connect: PinnedConnect
  timeoutMs?: number
}

type Asked<Value> =
  | { is: 'done'; value: Value }
  | { is: 'denied' }
  | { is: 'failed'; problem: ConnectionProblem }

/**
 * Asks for each thing a pipeline would need, at no cost: a live transcription that is never spoken
 * to, another without a recording, a speech without a text, and the two lists. A key may be good for only some of them, and what it is
 * good for can still be used.
 */
async function probeElevenLabs({
  endpoint,
  credential,
  fetch,
  connect,
  timeoutMs = PROBE_TIMEOUT_MS,
}: ProbeTarget): Promise<ProbeResult> {
  const signal = AbortSignal.timeout(timeoutMs)
  const account = { endpoint, credential, fetch, signal }
  const [liveModel] = ELEVENLABS_STT_MODELS.streaming
  const [batchModel] = ELEVENLABS_STT_MODELS.batch
  let isInvalid = false
  const asked = async <Value>(work: Promise<Value>): Promise<Asked<Value>> => {
    try {
      return { is: 'done', value: await work }
    } catch (error) {
      if (!(error instanceof ElevenLabsRefusal)) {
        return { is: 'failed', problem: problemOfFailure(error) }
      }
      if (error.failure === 'invalid_key') isInvalid = true
      // The live transcription says the same of a wrong key and of one without the permission.
      if (['auth_error', 'invalid_key', 'not_allowed'].includes(error.failure)) {
        return { is: 'denied' }
      }
      const problem = error.failure === 'bad_message' ? 'bad_response' : 'bad_status'
      return { is: 'failed', problem }
    }
  }
  const [live, batch, speaking, speechModels, voices] = await Promise.all([
    asked(
      tryLiveTranscription({
        endpoint,
        credential,
        connect,
        model: liveModel,
        language: 'pt',
        signal,
      })
    ),
    asked(tryToTranscribe(account, batchModel)),
    asked(tryToSpeak(account)),
    asked(listSpeechModels(account)),
    asked(listVoices(account)),
  ])
  const answers = [live, batch, speaking, speechModels, voices]
  const problems = answers.flatMap((answer) => (answer.is === 'failed' ? [answer.problem] : []))
  if (isInvalid || !answers.some(({ is }) => is === 'done')) {
    const hasAnswered =
      problems.length < answers.length ||
      problems.some((problem) => problem === 'bad_response' || problem === 'bad_status')
    return {
      reachability: hasAnswered ? 'reachable' : 'unreachable',
      problem: isInvalid ? 'unauthorized' : (problems[0] ?? 'unauthorized'),
      credentialProved: credential ? false : null,
      models: [],
      voices: null,
    }
  }
  const canSpeak = speaking.is === 'done'
  return {
    reachability: 'reachable',
    problem: problems[0] ?? null,
    credentialProved: credential ? true : null,
    models: [
      ...(live.is === 'done' ? ELEVENLABS_STT_MODELS.streaming : []).map((known) =>
        discovered('stt', known, { modes: ['streaming'], interimText: true })
      ),
      ...(batch.is === 'done' ? ELEVENLABS_STT_MODELS.batch : []).map((known) =>
        discovered('stt', known, { modes: ['batch'], interimText: false })
      ),
      ...(canSpeak && speechModels.is === 'done' ? speechModels.value : []).map(
        ({ id, name, languages }) => discovered('tts', id, { languages, ...withDetails({ name }) })
      ),
    ],
    voices: canSpeak && voices.is === 'done' ? voices.value : [],
  }
}

/**
 * Asks a service for its models, which costs nothing and reaches no model. Never repeats what the
 * service answered or which key was sent: only a problem's code leaves here.
 */
export async function probeConnection(target: ProbeTarget): Promise<ProbeResult> {
  const { adapterId, endpoint, credential, fetch, timeoutMs = PROBE_TIMEOUT_MS } = target
  if (adapterId === 'elevenlabs') return probeElevenLabs(target)
  const list = LISTS[adapterId]
  if (!list) throw new Error(`No probe for the adapter ${adapterId}`)
  const signal = AbortSignal.timeout(timeoutMs)
  const ask = (key?: string, path = list.path, init: { method?: string; body?: string } = {}) =>
    fetch(endpoint + path, {
      ...init,
      headers: key ? { authorization: `Bearer ${key}` } : {},
      signal,
    })
  const failed = (problem: ConnectionProblem, isReachable: boolean): ProbeResult => ({
    reachability: isReachable ? 'reachable' : 'unreachable',
    problem,
    credentialProved: credential ? false : null,
    models: [],
    voices: null,
  })

  let response: Response
  try {
    response = await ask(credential)
  } catch (error) {
    return failed(problemOfFailure(error), false)
  }
  const problem = problemOfStatus(response.status)
  if (problem) {
    await response.body?.cancel()
    return failed(problem, true)
  }
  let models: DiscoveredModel[]
  try {
    models = list.read(JSON.parse(await readBounded(response)), endpoint).slice(0, MAX_MODELS)
  } catch {
    return signal.aborted ? failed('timeout', false) : failed('bad_response', true)
  }

  const listed = (credentialProved: boolean | null): ProbeResult => ({
    reachability: 'reachable',
    problem: null,
    credentialProved,
    models,
    voices: null,
  })

  /** What a status says of a key; `undefined` when no answer came. */
  const verdictOf = async (answer: Promise<Response>) => {
    const settled = await answer.catch(() => undefined)
    await settled?.body?.cancel()
    return settled && problemOfStatus(settled.status)
  }
  if (isOpenRouter(endpoint)) {
    const [verdict, ...lists] = await Promise.all([
      credential ? verdictOf(ask(credential, '/key')) : null,
      ...OPENROUTER_AUDIO_LISTS.map(({ stage, path }) =>
        ask(credential, path)
          .then(async (answer) => readAudioList(stage, JSON.parse(await readBounded(answer))))
          .catch(() => undefined)
      ),
    ])
    if (verdict === 'unauthorized') return failed(verdict, true)
    models.push(
      ...lists
        .flatMap((list) => list ?? [])
        .map(({ stage, id, name, languages, voices }) =>
          discovered(stage, id, { languages, voices, ...withDetails({ name }) })
        )
    )
    return {
      ...listed(credential ? verdict === null : null),
      problem: lists.includes(undefined) ? 'bad_response' : null,
    }
  }
  if (adapterId === 'ollama') {
    models = await Promise.all(
      models.map(async (known) => {
        if (known.details?.reasoning !== 'by_default') return known
        const body = JSON.stringify({ model: known.model })
        const thinking = await ask(credential, '/api/show', { method: 'POST', body })
          .then(async (answer) => readThinking(JSON.parse(await readBounded(answer))))
          .catch(() => undefined)
        return { ...known, details: { ...known.details, ...thinking } }
      })
    )
  }
  if (!credential) return listed(null)
  return listed((await verdictOf(ask())) === 'unauthorized')
}
