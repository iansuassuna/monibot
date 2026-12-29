import type { llm, stt, tts } from '@livekit/agents'
import * as openai from '@livekit/agents-plugin-openai'
import OpenAI from 'openai'
import { ElevenLabsStt } from './elevenlabs-stt'
import { createElevenLabsTranscriber } from './elevenlabs-transcriber'
import { ElevenLabsTts } from './elevenlabs-tts'
import { LiveSttPlaceholder } from './live-transcriber'
import type { Recognizer } from './question-stream'
import type { ModelSettings } from './resolved-inference'
import { createTutorLlm } from './tutor-llm'
import { TutorTts } from './tutor-tts'

/** The models of one job, never shared with another. */
export interface VoiceModels {
  /** For the voice session. What transcribes is `recognizer`. */
  stt: stt.STT
  recognizer: Recognizer
  llm: llm.LLM
  tts: tts.TTS
  /** The voice session does not close the models it is given. */
  close: () => Promise<void>
}

function createRecognizer(settings: ModelSettings['stt']): Pick<VoiceModels, 'stt' | 'recognizer'> {
  if (settings.mode === 'streaming') {
    return {
      stt: new LiveSttPlaceholder(),
      recognizer: { mode: 'streaming', transcriber: createElevenLabsTranscriber(settings) },
    }
  }
  if (settings.adapterId === 'elevenlabs') {
    const speechToText = new ElevenLabsStt(settings)
    return { stt: speechToText, recognizer: { mode: 'batch', stt: speechToText } }
  }
  const { baseURL, apiKey, fetch: send, model, language } = settings
  const speechToText = new openai.STT({
    // As the plugin makes its own, which cannot be given a `fetch`.
    client: new OpenAI({ baseURL, apiKey, maxRetries: 0, ...(send ? { fetch: send } : {}) }),
    apiKey,
    model,
    language,
    // speaches serves Whisper on /v1/audio/transcriptions; utterances are cut by Silero VAD.
    useRealtime: false,
  })
  return { stt: speechToText, recognizer: { mode: 'batch', stt: speechToText } }
}

export function createVoiceModels(settings: ModelSettings): VoiceModels {
  const { stt: speechToText, recognizer } = createRecognizer(settings.stt)
  const tutorLlm = createTutorLlm(settings.llm)
  const textToSpeech =
    settings.tts.adapterId === 'elevenlabs'
      ? new ElevenLabsTts(settings.tts)
      : new TutorTts(settings.tts)
  return {
    stt: speechToText,
    recognizer,
    llm: tutorLlm,
    tts: textToSpeech,
    close: async () => {
      await Promise.all([speechToText.close(), tutorLlm.aclose(), textToSpeech.close()])
    },
  }
}
