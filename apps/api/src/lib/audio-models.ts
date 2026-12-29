import type { ModelOption } from '@monibot/types'
import { z } from 'zod'
import { lenient } from './service-answer'

type Stage = ModelOption['stage']

const NO_USE_IN_A_CALL = new Set([
  ...['embed', 'embedding', 'embeddings', 'rerank', 'reranker', 'moderation'],
  ...['image', 'dall', 'sora', 'video', 'realtime', 'live', 'translate', 'diarize'],
])
const TRANSCRIBES = new Set(['whisper', 'transcribe', 'asr', 'stt', 'scribe', 'parakeet'])
const SPEAKS = new Set(['tts', 'kokoro', 'piper'])

/** Models that a service lists and a call could not use. */
const LEFT_OUT: Record<string, RegExp> = {
  // Its voices stop on 2027-01-06, and what replaces them is another protocol.
  'api.openai.com': /tts/,
  // They speak English or Arabic, and only as WAV.
  'api.groq.com': /orpheus/,
}

/** https://developers.openai.com/api/docs/deprecations.md */
const OPENAI_STOPS = { models: /^(whisper-1|gpt-4o.*-transcribe)/, on: '2027-02-26' }

/**
 * What a model does. The common format lists names and nothing else, so the name has to tell; one
 * that says nothing is an LLM, which is what most are.
 */
export function modelByName(
  endpoint: string,
  model: string
): { stage: Stage; retiresOn: string | null } | undefined {
  const { hostname } = new URL(endpoint)
  const name = model.toLowerCase()
  if (LEFT_OUT[hostname]?.test(name)) return undefined
  const words = name.split(/[^a-z0-9]+/)
  if (words.some((word) => NO_USE_IN_A_CALL.has(word))) return undefined
  const stage = words.some((word) => TRANSCRIBES.has(word))
    ? 'stt'
    : words.some((word) => SPEAKS.has(word))
      ? 'tts'
      : 'llm'
  const stops = hostname === 'api.openai.com' && OPENAI_STOPS.models.test(name)
  return { stage, retiresOn: stops ? OPENAI_STOPS.on : null }
}

const audioListSchema = z.object({
  data: z.array(
    z.object({
      id: z.string().min(1),
      name: lenient(z.string().min(1)),
      output_modalities: lenient(
        z.array(
          z.object({
            languages: lenient(z.array(z.string().min(2)).min(1)),
            supported_parameters: lenient(
              z.object({ voice: lenient(z.object({ values: z.array(z.string().min(1)).min(1) })) })
            ),
          })
        )
      ),
      endpoints: lenient(z.array(z.object({ provider_name: z.string() }))),
    })
  ),
})

export interface AudioModel {
  stage: 'stt' | 'tts'
  id: string
  name: string | null
  languages: string[] | null
  voices: string[] | null
}

/** OpenRouter lists what transcribes and what speaks apart from its LLMs. */
export const OPENROUTER_AUDIO_LISTS = [
  { stage: 'stt', path: '/audio/transcriptions/models' },
  { stage: 'tts', path: '/audio/speech/models' },
] as const

/**
 * Leaves out what would not be the same in every sentence, or not be heard as it is:
 * - models run by several companies: OpenRouter picks one at random each time, and a transcription
 *   has no field to choose it;
 * - voices without a name to ask for;
 * - HeyGen's, whose audio comes at 44,100 Hz and would play at almost half the speed.
 */
export function readAudioList(stage: AudioModel['stage'], body: unknown): AudioModel[] {
  return audioListSchema.parse(body).data.flatMap(({ id, name, output_modalities, endpoints }) => {
    if (new Set(endpoints?.map(({ provider_name }) => provider_name)).size !== 1) return []
    const [output] = output_modalities ?? []
    const voices = output?.supported_parameters?.voice?.values ?? null
    if (stage === 'tts' && (!voices || id.startsWith('heygen/'))) return []
    return [{ stage, id, name: name ?? null, languages: output?.languages ?? null, voices }]
  })
}
