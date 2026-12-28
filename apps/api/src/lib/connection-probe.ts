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
  type ModelOption,
  modelOptionSchema,
} from '@monibot/types'
import { z } from 'zod'
import { ElevenLabsRefusal, tryLiveTranscription } from './elevenlabs'

const PROBE_TIMEOUT_MS = 10_000
/** The largest known catalog has about 1 MB. */
const MAX_ANSWER_BYTES = 5 * 1024 * 1024
const MAX_MODELS = 2000

type DiscoveredModel = Omit<ModelOption, 'connectionRevisionId'>

export type ProbeResult = Pick<Connection, 'reachability' | 'problem' | 'credentialProved'> & {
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

const openAiListSchema = z.object({ data: z.array(z.object({ id: z.string().min(1) })) })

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
      details: z.object({ families: z.array(z.string()).nullish() }).nullish(),
    })
  ),
})

/** Where each protocol lists its models, and how to read the list. */
const LISTS: Record<string, { path: string; read: (body: unknown) => DiscoveredModel[] }> = {
  'openai-compatible': {
    path: '/models',
    read: (body) => openAiListSchema.parse(body).data.map(({ id }) => discovered('llm', id)),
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
      ollamaListSchema.parse(body).models.map(({ name, details }) => {
        const embeds = details?.families?.some((family) => family.includes('bert'))
        // It lists a model installed without a tag as `name:latest`.
        return discovered(embeds ? 'embeddings' : 'llm', name.replace(/:latest$/, ''))
      }),
  },
}

async function readBounded(response: Response): Promise<string> {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength
    // Leaving the loop cancels the rest of the answer.
    if (size > MAX_ANSWER_BYTES) throw new Error('The answer is too long')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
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

/** It lists no realtime models, so a transcription that is never spoken to proves the credential. */
async function probeElevenLabs({
  endpoint,
  credential,
  connect,
  timeoutMs = PROBE_TIMEOUT_MS,
}: ProbeTarget): Promise<ProbeResult> {
  const signal = AbortSignal.timeout(timeoutMs)
  const [model] = ELEVENLABS_STT_MODELS
  const settled = (problem: ConnectionProblem | null, isReachable: boolean): ProbeResult => ({
    reachability: isReachable ? 'reachable' : 'unreachable',
    problem,
    credentialProved: credential ? problem === null : null,
    models: problem
      ? []
      : ELEVENLABS_STT_MODELS.map((known) =>
          discovered('stt', known, { modes: ['streaming'], interimText: true })
        ),
  })
  try {
    await tryLiveTranscription({ endpoint, credential, connect, model, language: 'pt', signal })
    return settled(null, true)
  } catch (error) {
    if (!(error instanceof ElevenLabsRefusal)) {
      const problem = problemOfFailure(error)
      return settled(problem, problem === 'bad_response')
    }
    if (error.failure === 'auth_error') return settled('unauthorized', true)
    return settled(error.failure === 'bad_message' ? 'bad_response' : 'bad_status', true)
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
  const ask = (key?: string) =>
    fetch(endpoint + list.path, {
      headers: key ? { authorization: `Bearer ${key}` } : {},
      signal,
    })
  const failed = (problem: ConnectionProblem, isReachable: boolean): ProbeResult => ({
    reachability: isReachable ? 'reachable' : 'unreachable',
    problem,
    credentialProved: credential ? false : null,
    models: [],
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
    models = list.read(JSON.parse(await readBounded(response))).slice(0, MAX_MODELS)
  } catch {
    return signal.aborted ? failed('timeout', false) : failed('bad_response', true)
  }

  const anonymous = credential ? await ask().catch(() => undefined) : undefined
  await anonymous?.body?.cancel()
  const isRefused = anonymous && problemOfStatus(anonymous.status) === 'unauthorized'
  return {
    reachability: 'reachable',
    problem: null,
    credentialProved: credential ? Boolean(isRefused) : null,
    models,
  }
}
