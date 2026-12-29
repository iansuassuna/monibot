import type { PinnedConnect, PinnedFetch } from '@monibot/outbound'
import {
  type ConnectionVoice,
  type ElevenLabsFailure,
  elevenLabsAudioMessage,
  elevenLabsSpeechRequest,
  elevenLabsSttUrl,
  elevenLabsTranscriptionRequest,
  elevenLabsTranscriptSchema,
  type PcmSpeech,
  readElevenLabsMessage,
} from '@monibot/types'
import { z } from 'zod'
import { lenient, readBounded } from './service-answer'

/** The service answered that it will not do it. */
export class ElevenLabsRefusal extends Error {
  constructor(
    readonly failure:
      | ElevenLabsFailure
      | 'closed'
      | 'invalid_key'
      /** The key is good, and may not do this. */
      | 'not_allowed'
      | 'limit_reached'
      | 'request_refused'
  ) {
    super(`ElevenLabs refused: ${failure}`)
    this.name = 'ElevenLabsRefusal'
  }
}

const SAMPLE_RATE = 16_000

/**
 * Opens a live transcription as the worker does, and closes it. Without silence to transcribe it
 * settles once the service accepted the credential, which is before any audio, and costs nothing.
 */
export async function tryLiveTranscription({
  endpoint,
  credential,
  connect,
  model,
  language,
  silenceSeconds = 0,
  signal,
}: {
  endpoint: string
  credential: string | undefined
  connect: PinnedConnect
  model: string
  language: string
  silenceSeconds?: number
  signal: AbortSignal
}): Promise<void> {
  const ending = new AbortController()
  const silence = Buffer.alloc(silenceSeconds * SAMPLE_RATE * 2).toString('base64')
  const url = elevenLabsSttUrl(endpoint, { model, language, sampleRate: SAMPLE_RATE })
  try {
    await new Promise<void>((resolve, reject) => {
      const refuse = (failure: ElevenLabsRefusal['failure']) =>
        reject(new ElevenLabsRefusal(failure))
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      const socket = connect(url, {
        headers: credential ? { 'xi-api-key': credential } : {},
        signal: AbortSignal.any([signal, ending.signal]),
        onMessage: (data) => {
          const message = readElevenLabsMessage(data)
          if (message?.type === 'failed') refuse(message.failure)
          if (message?.type === 'final') resolve()
          if (message?.type !== 'started') return
          if (silenceSeconds === 0) return resolve()
          const audio = elevenLabsAudioMessage(silence, { sampleRate: SAMPLE_RATE, commit: true })
          socket.then(({ send }) => send(audio)).catch(reject)
        },
        onClose: () => refuse('closed'),
      })
      socket.catch(reject)
    })
  } finally {
    ending.abort()
  }
}

interface Account {
  endpoint: string
  credential: string | undefined
  fetch: PinnedFetch
  signal: AbortSignal
}

const errorSchema = z.object({
  detail: z.object({ status: lenient(z.string()), code: lenient(z.string()) }),
})
const PERMISSION_CODES = ['missing_permissions', 'insufficient_permissions']

/** A wrong key and one without the permission may both answer 401: only the body tells them apart. */
async function refusalOf(response: Response): Promise<ElevenLabsRefusal> {
  const { status } = response
  if (status === 401) {
    const body = await readBounded(response)
      .then((text) => errorSchema.safeParse(JSON.parse(text)))
      .catch(() => undefined)
    const said = [body?.data?.detail.status, body?.data?.detail.code]
    const lacksPermission = PERMISSION_CODES.some((code) => said.includes(code))
    return new ElevenLabsRefusal(lacksPermission ? 'not_allowed' : 'invalid_key')
  }
  await response.body?.cancel()
  if (status === 403) return new ElevenLabsRefusal('not_allowed')
  if (status === 402 || status === 429) return new ElevenLabsRefusal('limit_reached')
  return new ElevenLabsRefusal(status >= 400 && status < 500 ? 'request_refused' : 'error')
}

const keyOf = ({ credential }: Account): Record<string, string> =>
  credential ? { 'xi-api-key': credential } : {}

/** Asks for a text as the worker does. The caller reads the audio, or cancels it. */
export async function requestSpeech(
  account: Account,
  speech: { model: string; voice: string; text: string }
): Promise<Response> {
  const { url, body } = elevenLabsSpeechRequest(account.endpoint, speech)
  const response = await account.fetch(url, {
    method: 'POST',
    headers: { ...keyOf(account), 'content-type': 'application/json' },
    body,
    signal: account.signal,
    keepalive: false,
  })
  if (!response.ok) throw await refusalOf(response)
  if (/json|text/.test(response.headers.get('content-type') ?? '')) {
    await response.body?.cancel()
    throw new ElevenLabsRefusal('bad_message')
  }
  return response
}

/** Transcribes a speech that ended, as the worker does. */
export async function transcribe(
  account: Account,
  speech: { model: string; language: string; speech: PcmSpeech | null }
): Promise<string> {
  const { url, body } = elevenLabsTranscriptionRequest(account.endpoint, speech)
  const response = await account.fetch(url, {
    method: 'POST',
    headers: keyOf(account),
    body,
    signal: account.signal,
    keepalive: false,
  })
  return (await readAnswer(account, response, elevenLabsTranscriptSchema)).text
}

/**
 * Sends no speech, which costs nothing. The key is looked at before the speech is missed, but after
 * the model, so it has to be one that exists.
 */
export const tryToTranscribe = (account: Account, model: string): Promise<void> =>
  allowingComplaints(transcribe(account, { model, language: 'pt', speech: null }))

/** Both are in ElevenLabs' own examples. Which ones they are does not matter: nothing is spoken. */
const ANY_SPEECH = { model: 'eleven_flash_v2_5', voice: 'JBFqnCBsd6RMkjVDRZzb' }

/**
 * Asks for no text at all, which costs nothing. A key that may not speak is refused before the text
 * is looked at, so a complaint about the request itself means that this one may.
 */
export const tryToSpeak = (account: Account): Promise<void> =>
  allowingComplaints(
    requestSpeech(account, { ...ANY_SPEECH, text: '' }).then(({ body }) => body?.cancel())
  )

/** For a request that is incomplete on purpose. */
async function allowingComplaints(request: Promise<unknown>): Promise<void> {
  try {
    await request
  } catch (error) {
    if (!(error instanceof ElevenLabsRefusal) || error.failure !== 'request_refused') throw error
  }
}

async function readAnswer<Answer extends z.ZodType>(
  account: Account,
  response: Response,
  schema: Answer
): Promise<z.infer<Answer>> {
  if (!response.ok) throw await refusalOf(response)
  try {
    return schema.parse(JSON.parse(await readBounded(response)))
  } catch (error) {
    if (account.signal.aborted) throw error
    throw new ElevenLabsRefusal('bad_message')
  }
}

async function readList<List extends z.ZodType>(
  account: Account,
  path: string,
  schema: List
): Promise<z.infer<List>> {
  const response = await account.fetch(`${account.endpoint.replace(/\/+$/, '')}${path}`, {
    headers: keyOf(account),
    signal: account.signal,
  })
  return readAnswer(account, response, schema)
}

const textSchema = z.string().trim().min(1)
const languageSchema = z.string().trim().min(2)

const modelsSchema = z.array(
  z.object({
    model_id: textSchema,
    name: lenient(textSchema),
    can_do_text_to_speech: lenient(z.boolean()),
    languages: lenient(z.array(z.object({ language_id: languageSchema })).min(1)),
  })
)

/** Its models that speak. */
export async function listSpeechModels(
  account: Account
): Promise<{ id: string; name: string | null; languages: string[] | null }[]> {
  const models = await readList(account, '/v1/models', modelsSchema)
  return models
    .filter((model) => model.can_do_text_to_speech)
    .map(({ model_id: id, name, languages }) => ({
      id,
      name: name ?? null,
      languages: languages?.map(({ language_id }) => language_id) ?? null,
    }))
}

const voicesPageSchema = z.object({
  voices: z.array(
    z.object({
      voice_id: textSchema,
      name: lenient(textSchema),
      description: lenient(textSchema),
      labels: lenient(
        z.object({
          gender: lenient(textSchema),
          age: lenient(textSchema),
          accent: lenient(textSchema),
          language: lenient(languageSchema),
        })
      ),
      verified_languages: lenient(z.array(z.object({ language: languageSchema }))),
    })
  ),
  has_more: lenient(z.boolean()),
  next_page_token: lenient(z.string().min(1)),
})

const VOICES_PER_PAGE = 100
const MAX_VOICE_PAGES = 5

/** The account's voices: the service's own and the ones added to it. */
export async function listVoices(account: Account): Promise<ConnectionVoice[]> {
  const found = new Map<string, ConnectionVoice>()
  let next: string | undefined
  for (let page = 0; page < MAX_VOICE_PAGES; page += 1) {
    const query = new URLSearchParams({
      page_size: String(VOICES_PER_PAGE),
      include_total_count: 'false',
      ...(next ? { next_page_token: next } : {}),
    })
    const answer = await readList(account, `/v2/voices?${query}`, voicesPageSchema)
    for (const { voice_id: id, name, description, labels, verified_languages } of answer.voices) {
      const languages = new Set(
        [labels?.language, ...(verified_languages ?? []).map(({ language }) => language)].filter(
          (language) => language != null
        )
      )
      found.set(id, {
        id,
        name: name ?? id,
        description: description ?? null,
        gender: labels?.gender ?? null,
        age: labels?.age ?? null,
        accent: labels?.accent ?? null,
        languages: languages.size > 0 ? [...languages] : null,
      })
    }
    if (!answer.has_more || !answer.next_page_token) break
    next = answer.next_page_token
  }
  return [...found.values()]
}
