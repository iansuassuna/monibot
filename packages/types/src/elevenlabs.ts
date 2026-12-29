import { z } from 'zod'
import { SPEECH_PLAYED_HZ } from './constants'
import type { SttMode } from './pipeline-adapters'
import { type PcmSpeech, wavOf } from './wav'

/** ElevenLabs' models that transcribe. Its list of models leaves them out. */
export const ELEVENLABS_STT_MODELS: Record<SttMode, readonly [string, ...string[]]> = {
  streaming: ['scribe_v2_realtime', 'scribe_v3_live'],
  batch: ['scribe_v3', 'scribe_v2'],
}

/** Each model has one mode, told by its name: the address of one mode refuses models of the other. */
export const elevenLabsSttMode = (model: string): SttMode =>
  /realtime|live/i.test(model) ? 'streaming' : 'batch'

export interface ElevenLabsAudioFormat {
  /** 16-bit mono PCM: 8000, 16000, 22050, 24000, 44100 or 48000. */
  sampleRate: number
}

/** Where one live transcription connects. Its speech is cut by us, never by the service. */
export function elevenLabsSttUrl(
  endpoint: string,
  { model, language, sampleRate }: ElevenLabsAudioFormat & { model: string; language: string }
): string {
  const query = new URLSearchParams({
    model_id: model,
    language_code: language,
    audio_format: `pcm_${sampleRate}`,
    commit_strategy: 'manual',
  })
  return `${endpoint.replace(/\/+$/, '')}/v1/speech-to-text/realtime?${query}`
}

/** `commit` asks for the final text of everything sent since the last one. */
export const elevenLabsAudioMessage = (
  audioBase64: string,
  { sampleRate, commit }: ElevenLabsAudioFormat & { commit: boolean }
): string =>
  JSON.stringify({
    message_type: 'input_audio_chunk',
    audio_base_64: audioBase64,
    commit,
    sample_rate: sampleRate,
  })

/**
 * The request for the text of a speech that ended. Only what was said: by default the service also
 * writes sounds into the text, such as "(risos)", and the student never said those.
 */
export function elevenLabsTranscriptionRequest(
  endpoint: string,
  { model, language, speech }: { model: string; language: string; speech: PcmSpeech | null }
): { url: string; body: FormData } {
  const body = new FormData()
  body.set('model_id', model)
  body.set('language_code', language)
  body.set('tag_audio_events', 'false')
  body.set('diarize', 'false')
  body.set('timestamps_granularity', 'none')
  if (speech) body.set('file', wavOf(speech), 'fala.wav')
  return { url: `${endpoint.replace(/\/+$/, '')}/v1/speech-to-text`, body }
}

export const elevenLabsTranscriptSchema = z.object({ text: z.string() })

/** A voice's code, which goes in an address: a name typed in its place never reaches the service. */
export const isElevenLabsVoice = (voice: string): boolean => /^[A-Za-z0-9]{1,64}$/.test(voice)

/**
 * The request for a text as raw 16-bit mono PCM, which arrives while it is still being made. No
 * language goes with it: some models refuse one, and all of them read it from the text.
 */
export function elevenLabsSpeechRequest(
  endpoint: string,
  { model, voice, text }: { model: string; voice: string; text: string }
): { url: string; body: string } {
  if (!isElevenLabsVoice(voice)) throw new Error('Not the code of a voice')
  const root = `${endpoint.replace(/\/+$/, '')}/v1/text-to-speech`
  return {
    url: `${root}/${voice}/stream?output_format=pcm_${SPEECH_PLAYED_HZ}`,
    body: JSON.stringify({ text, model_id: model }),
  }
}

/** Why it stops. Ends the connection. */
const FAILURES = [
  'auth_error',
  'quota_exceeded',
  'transcriber_error',
  'input_error',
  'invalid_request',
  'commit_throttled',
  'unaccepted_terms',
  'rate_limited',
  'queue_overflow',
  'resource_exhausted',
  'session_time_limit_exceeded',
  'chunk_size_exceeded',
  'insufficient_audio_activity',
  'error',
] as const
export type ElevenLabsFailure = (typeof FAILURES)[number] | 'bad_message'

export type ElevenLabsMessage =
  | { type: 'started' }
  /** Replaces the partial text before it. */
  | { type: 'partial'; text: string }
  | { type: 'final'; text: string }
  | { type: 'failed'; failure: ElevenLabsFailure }

const messageSchema = z.object({
  message_type: z.string(),
  text: z.string().optional(),
  error: z.unknown().optional(),
})

/**
 * Reads a message of the service; `undefined` for the ones we do not use. A failure keeps only its
 * code: the text that comes with it is the service's own, and may quote what was sent.
 */
export function readElevenLabsMessage(data: string): ElevenLabsMessage | undefined {
  let body: unknown
  try {
    body = JSON.parse(data)
  } catch {
    return { type: 'failed', failure: 'bad_message' }
  }
  const message = messageSchema.safeParse(body)
  if (!message.success) return { type: 'failed', failure: 'bad_message' }
  const { message_type: type, text = '', error } = message.data
  if (type === 'session_started') return { type: 'started' }
  if (type === 'partial_transcript') return { type: 'partial', text }
  if (type === 'committed_transcript') return { type: 'final', text }
  const failure = FAILURES.find((known) => known === type)
  if (failure) return { type: 'failed', failure }
  return error === undefined ? undefined : { type: 'failed', failure: 'error' }
}
