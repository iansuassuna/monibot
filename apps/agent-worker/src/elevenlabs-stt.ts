import { mergeFrames, normalizeLanguage, stt } from '@livekit/agents'
import type { AudioFrame } from '@livekit/rtc-node'
import type { PinnedFetch } from '@monibot/outbound'
import { elevenLabsTranscriptionRequest, elevenLabsTranscriptSchema } from '@monibot/types'

export interface ElevenLabsSttSettings {
  endpoint: string
  apiKey: string
  model: string
  language: string
  fetch: PinnedFetch
}

/** Its message names a code of ours, never what the service said. */
export class ElevenLabsTranscriptionError extends Error {
  constructor(readonly code: string) {
    super(`ElevenLabs did not transcribe: ${code}`)
    this.name = 'ElevenLabsTranscriptionError'
  }
}

/** ElevenLabs' models that transcribe a stretch of speech after its end, as Whisper does. */
export class ElevenLabsStt extends stt.STT {
  label = 'elevenlabs.STT'

  constructor(private readonly settings: ElevenLabsSttSettings) {
    super({ streaming: false, interimResults: false })
  }

  override get model(): string {
    return this.settings.model
  }

  override get provider(): string {
    return new URL(this.settings.endpoint).host
  }

  protected override async _recognize(
    speech: AudioFrame | AudioFrame[],
    signal?: AbortSignal
  ): Promise<stt.SpeechEvent> {
    const { endpoint, apiKey, model, language, fetch: send } = this.settings
    const { data, sampleRate } = mergeFrames(speech)
    const pcm = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    const { url, body } = elevenLabsTranscriptionRequest(endpoint, {
      model,
      language,
      speech: { pcm, sampleRate },
    })
    const response = await send(url, {
      method: 'POST',
      headers: { 'xi-api-key': apiKey },
      body,
      signal,
      keepalive: false,
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new ElevenLabsTranscriptionError(`http_${response.status}`)
    }
    return {
      type: stt.SpeechEventType.FINAL_TRANSCRIPT,
      alternatives: [
        {
          text: await textOf(response, signal),
          language: normalizeLanguage(language),
          startTime: 0,
          endTime: 0,
          confidence: 0,
        },
      ],
    }
  }

  override stream(): stt.SpeechStream {
    throw new Error('Speech is transcribed after its end, by QuestionStream')
  }
}

/** What a parser says of an answer it cannot read may quote the student. */
async function textOf(response: Response, signal: AbortSignal | undefined): Promise<string> {
  try {
    return elevenLabsTranscriptSchema.parse(await response.json()).text
  } catch (error) {
    throw signal?.aborted ? error : new ElevenLabsTranscriptionError('bad_response')
  }
}
