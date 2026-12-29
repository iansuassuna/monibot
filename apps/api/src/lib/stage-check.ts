import type { PinnedConnect, PinnedFetch } from '@monibot/outbound'
import { openRouterRouting, type PipelineConfigV2, type StageProblem } from '@monibot/types'
import { z } from 'zod'
import { problemOfFailure } from './connection-probe'
import { ElevenLabsRefusal, requestSpeech, tryLiveTranscription } from './elevenlabs'

/** The first request may have to load the model. */
const CHECK_TIMEOUT_MS = 45_000
/** Far more than what comes before the first piece of any answer. */
const MAX_ANSWER_CHARS = 64 * 1024
const SILENCE_SECONDS = 1
const SILENCE_HZ = 16_000
/** ElevenLabs only starts to transcribe after 2 s of audio. */
const LIVE_SILENCE_SECONDS = 3

/** Where a stage runs. It holds a credential: never log or return it. */
export interface StageService {
  adapterId: string
  endpoint: string
  credential: string | undefined
  fetch: PinnedFetch
  connect: PinnedConnect
}

type Problem = StageProblem | null

function problemOfStatus(status: number): Problem {
  if (status >= 200 && status < 300) return null
  if (status === 401 || status === 403) return 'unauthorized'
  if (status === 402 || status === 429) return 'limit_reached'
  // The address was proved by the connection's own test, so a 404 here is about the model.
  return status >= 400 && status < 500 ? 'request_refused' : 'bad_status'
}

/** Root of the service's OpenAI-compatible routes: the same addresses the worker uses. */
export const openAiRoot = ({ adapterId, endpoint }: StageService) =>
  // `/v1` is part of the protocol at the root of the other servers.
  adapterId === 'openai-compatible' ? endpoint : `${endpoint}/v1`

/** What an answer is asked for with, besides the messages: the same as in a call. */
export const llmParameters = ({
  model,
  temperature,
  reasoningEffort,
  provider,
}: Omit<PipelineConfigV2['llm'], 'adapterId' | 'connectionRevisionId'>) => ({
  model,
  ...(temperature === null ? {} : { temperature }),
  ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
  ...(provider ? { provider: openRouterRouting(provider) } : {}),
})

/** Sends one request and reads its answer. What the service said never leaves here. */
async function ask(
  service: StageService,
  path: string,
  body: BodyInit,
  read: (response: Response) => Promise<Problem>,
  timeoutMs: number
): Promise<Problem> {
  const signal = AbortSignal.timeout(timeoutMs)
  let response: Response
  try {
    response = await service.fetch(openAiRoot(service) + path, {
      method: 'POST',
      headers: {
        ...(typeof body === 'string' ? { 'content-type': 'application/json' } : {}),
        ...(service.credential ? { authorization: `Bearer ${service.credential}` } : {}),
      },
      body,
      signal,
      keepalive: false,
    })
  } catch (error) {
    return problemOfFailure(error)
  }
  try {
    return problemOfStatus(response.status) ?? (await read(response))
  } catch {
    return signal.aborted ? 'timeout' : 'bad_response'
  } finally {
    // Also stops an answer that is still being written, and paid for.
    if (!response.body?.locked) await response.body?.cancel().catch(() => undefined)
  }
}

const pieceSchema = z.union([
  z.object({ error: z.unknown().refine((error) => error != null) }),
  z.object({ choices: z.array(z.unknown()) }),
])

/** Reads up to the first piece of a streamed answer. Leaving the loop cancels the rest. */
async function readFirstPiece(response: Response): Promise<Problem> {
  const decoder = new TextDecoder()
  let text = ''
  for await (const chunk of response.body ?? []) {
    text += decoder.decode(chunk, { stream: true })
    const lines = text.split('\n')
    text = lines.pop() ?? ''
    const data = lines.find((line) => line.startsWith('data:'))?.slice('data:'.length)
    if (data) return 'error' in pieceSchema.parse(JSON.parse(data)) ? 'request_refused' : null
    if (text.length > MAX_ANSWER_CHARS) break
  }
  return 'bad_response'
}

/** Asks for an answer as the worker does, with the pipeline's exact parameters. */
export const checkLlm = (
  service: StageService,
  llm: Parameters<typeof llmParameters>[0],
  timeoutMs = CHECK_TIMEOUT_MS
): Promise<Problem> =>
  ask(
    service,
    '/chat/completions',
    JSON.stringify({
      ...llmParameters(llm),
      messages: [{ role: 'user', content: 'Responda apenas: ok' }],
      stream: true,
    }),
    readFirstPiece,
    timeoutMs
  )

const SPOKEN_TEST = 'Teste.'

/** Reads up to the first sound. Leaving the loop cancels the rest. */
async function readFirstSound(response: Response): Promise<Problem> {
  if (/json|text/.test(response.headers.get('content-type') ?? '')) return 'bad_response'
  for await (const chunk of response.body ?? []) if (chunk.byteLength > 0) return null
  return 'bad_response'
}

const ELEVENLABS_LIMITS = new Set<string>([
  'limit_reached',
  'quota_exceeded',
  'rate_limited',
  'resource_exhausted',
])
const ELEVENLABS_REFUSALS = new Set<string>([
  'request_refused',
  'invalid_request',
  'input_error',
  'unaccepted_terms',
])
const ELEVENLABS_DENIALS = new Set<string>(['auth_error', 'invalid_key', 'not_allowed'])

/** Why ElevenLabs did not do what a stage asked of it. */
function problemOfElevenLabs(error: unknown): Problem {
  if (!(error instanceof ElevenLabsRefusal)) return problemOfFailure(error)
  const { failure } = error
  if (ELEVENLABS_DENIALS.has(failure)) return 'unauthorized'
  if (failure === 'bad_message') return 'bad_response'
  if (ELEVENLABS_LIMITS.has(failure)) return 'limit_reached'
  return ELEVENLABS_REFUSALS.has(failure) ? 'request_refused' : 'bad_status'
}

async function checkElevenLabsTts(
  service: StageService,
  { model, voice }: Pick<PipelineConfigV2['tts'], 'model' | 'voice'>,
  timeoutMs: number
): Promise<Problem> {
  const signal = AbortSignal.timeout(timeoutMs)
  try {
    const speech = { model, voice, text: SPOKEN_TEST }
    return await readFirstSound(await requestSpeech({ ...service, signal }, speech))
  } catch (error) {
    return signal.aborted ? 'timeout' : problemOfElevenLabs(error)
  }
}

export const checkTts = (
  service: StageService,
  {
    model,
    voice,
    sampleRateHz,
  }: Omit<PipelineConfigV2['tts'], 'adapterId' | 'connectionRevisionId'>,
  timeoutMs = CHECK_TIMEOUT_MS
): Promise<Problem> => {
  if (service.adapterId === 'elevenlabs') {
    return checkElevenLabsTts(service, { model, voice }, timeoutMs)
  }
  return ask(
    service,
    '/audio/speech',
    JSON.stringify({
      model,
      voice,
      input: SPOKEN_TEST,
      response_format: 'pcm',
      speed: 1,
      ...(sampleRateHz === undefined ? {} : { sample_rate: sampleRateHz }),
    }),
    readFirstSound,
    timeoutMs
  )
}

/** One second of silence: enough to prove the model answers, and nobody's voice. */
function silence(): Blob {
  const size = SILENCE_SECONDS * SILENCE_HZ * 2
  const wav = Buffer.alloc(44 + size)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + size, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(SILENCE_HZ, 24)
  wav.writeUInt32LE(SILENCE_HZ * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(size, 40)
  return new Blob([wav], { type: 'audio/wav' })
}

async function checkLiveStt(
  { endpoint, credential, connect }: StageService,
  { model, language }: Pick<PipelineConfigV2['stt'], 'model' | 'language'>,
  timeoutMs: number
): Promise<Problem> {
  try {
    await tryLiveTranscription({
      endpoint,
      credential,
      connect,
      model,
      language,
      silenceSeconds: LIVE_SILENCE_SECONDS,
      signal: AbortSignal.timeout(timeoutMs),
    })
    return null
  } catch (error) {
    return problemOfElevenLabs(error)
  }
}

export function checkStt(
  service: StageService,
  { model, language }: Pick<PipelineConfigV2['stt'], 'model' | 'language'>,
  timeoutMs = CHECK_TIMEOUT_MS
): Promise<Problem> {
  if (service.adapterId === 'elevenlabs') {
    return checkLiveStt(service, { model, language }, timeoutMs)
  }
  const form = new FormData()
  form.set('file', silence(), 'silencio.wav')
  form.set('model', model)
  form.set('language', language)
  form.set('response_format', 'json')
  return ask(
    service,
    '/audio/transcriptions',
    form,
    async (response) => {
      z.object({ text: z.string() }).parse(await response.json())
      return null
    },
    timeoutMs
  )
}
