import { createLogger } from '@monibot/logger'
import type { PinnedFetch } from '@monibot/outbound'
import { wavOf } from '@monibot/types'
import { z } from 'zod'
import type { ModelSettings } from './resolved-inference'

const logger = createLogger('WakeModels')

/** A large model comes from a slow disk; after this, the first question tries by itself. */
const LOAD_TIMEOUT_MS = 120_000
const LIST_TIMEOUT_MS = 3_000
const SILENCE = { pcm: new Uint8Array(32_000), sampleRate: 16_000 }

const loadedSchema = z.object({ models: z.array(z.string()) })

interface Client {
  baseURL: string
  apiKey: string
  model: string
  fetch?: PinnedFetch
}

/** `/v1` is what these servers share with the other services; their own routes are beside it. */
const besideV1 = ({ baseURL }: Client, path: string) => baseURL.replace(/\/v1$/, '') + path

async function answered(response: Response) {
  // What it says is of no use, and a transcription of nothing is not to be read.
  await response.body?.cancel()
  if (!response.ok) throw new Error(`The service answered ${response.status}`)
}

/** Without a prompt, Ollama only loads the model. One already loaded answers at once. */
async function wakeOllama(client: Client) {
  const { apiKey, model, fetch: send = fetch } = client
  await answered(
    await send(besideV1(client, '/api/generate'), {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model, stream: false }),
      signal: AbortSignal.timeout(LOAD_TIMEOUT_MS),
    })
  )
}

/**
 * Transcribes a second of silence. Speaches has a route that only loads, but it keeps as loaded a
 * model that failed to. Nothing is sent when the model is there: it would take the processor from
 * a student in another call.
 */
async function wakeWhisper(client: Client) {
  const { baseURL, apiKey, model, fetch: send = fetch } = client
  const headers = { authorization: `Bearer ${apiKey}` }
  const isLoaded = await send(besideV1(client, '/api/ps'), {
    headers,
    signal: AbortSignal.timeout(LIST_TIMEOUT_MS),
  })
    .then(async (response) => loadedSchema.parse(await response.json()).models.includes(model))
    .catch(() => false)
  if (isLoaded) return
  const form = new FormData()
  form.set('file', wavOf(SILENCE), 'silence.wav')
  form.set('model', model)
  await answered(
    await send(`${baseURL}/audio/transcriptions`, {
      method: 'POST',
      headers,
      body: form,
      signal: AbortSignal.timeout(LOAD_TIMEOUT_MS),
    })
  )
}

/**
 * Loads the models that this session runs on Ollama and Speaches, which unload what is idle: the
 * first question would wait for them. Never fails and is not to be waited for: the greeting does
 * not need them, and a service that is down shows in the first question as it always did. The
 * voice is left out, because the greeting itself loads it.
 */
export async function wakeModels({ stt, llm }: Pick<ModelSettings, 'stt' | 'llm'>): Promise<void> {
  const wake = async (stage: string, load: () => Promise<void>) => {
    const startedAt = Date.now()
    try {
      await load()
      logger.info('Model ready', { stage, waitedMs: Date.now() - startedAt })
    } catch (error) {
      logger.warn('Could not load the model before the first question', { stage, error })
    }
  }
  await Promise.all([
    ...(stt.adapterId === 'speaches' ? [wake('stt', () => wakeWhisper(stt))] : []),
    ...(llm.adapterId === 'ollama' ? [wake('llm', () => wakeOllama(llm))] : []),
  ])
}
