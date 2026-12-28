import type { llm, stt, tts } from '@livekit/agents'
import * as openai from '@livekit/agents-plugin-openai'
import OpenAI from 'openai'
import type { ModelSettings } from './resolved-inference'
import { createTutorLlm } from './tutor-llm'
import { TutorTts } from './tutor-tts'

/** The models of one job, never shared with another. */
export interface VoiceModels {
  stt: stt.STT
  llm: llm.LLM
  tts: tts.TTS
  /** The voice session does not close the models it is given. */
  close: () => Promise<void>
}

export function createVoiceModels(settings: ModelSettings): VoiceModels {
  const { baseURL, apiKey, fetch: send, model, language } = settings.stt
  const speechToText = new openai.STT({
    // As the plugin makes its own, which cannot be given a `fetch`.
    client: new OpenAI({ baseURL, apiKey, maxRetries: 0, ...(send ? { fetch: send } : {}) }),
    apiKey,
    model,
    language,
    // speaches serves Whisper on /v1/audio/transcriptions; utterances are cut by Silero VAD.
    useRealtime: false,
  })
  const tutorLlm = createTutorLlm(settings.llm)
  const textToSpeech = new TutorTts(settings.tts)
  return {
    stt: speechToText,
    llm: tutorLlm,
    tts: textToSpeech,
    close: async () => {
      await Promise.all([speechToText.close(), tutorLlm.aclose(), textToSpeech.close()])
    },
  }
}
