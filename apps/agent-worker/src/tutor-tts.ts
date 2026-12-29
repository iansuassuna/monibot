import type { APIConnectOptions } from '@livekit/agents'
import * as openai from '@livekit/agents-plugin-openai'
import type { PinnedFetch } from '@monibot/outbound'
import type { SPEECH_PLAYED_HZ } from '@monibot/types'
import OpenAI, { APIUserAbortError } from 'openai'

class SentenceSpeech extends openai.ChunkedStream {
  protected override async run(): Promise<void> {
    try {
      await super.run()
    } catch (error) {
      if (!(error instanceof APIUserAbortError)) throw error
    }
  }
}

export interface TutorTtsSettings {
  baseURL: string
  apiKey: string
  model: string
  voice: string
  /** Unset, the audio comes at the voice's own rate and is played as 24,000 Hz. */
  sampleRateHz?: typeof SPEECH_PLAYED_HZ
  fetch?: PinnedFetch
}

/**
 * The plugin's TTS, except that an aborted synthesis is a cancellation and not a failure.
 *
 * Cutting an answer short aborts every sentence still being synthesized, and the plugin reports
 * each one as an unrecoverable error. After more than three of them with no audio in between, the
 * SDK closes the voice session and MoniBot leaves the call.
 */
export class TutorTts extends openai.TTS {
  private readonly client: OpenAI
  private readonly voice: string
  private readonly sampleRateHz: TutorTtsSettings['sampleRateHz']

  constructor({ baseURL, apiKey, model, voice, sampleRateHz, fetch: send }: TutorTtsSettings) {
    const client = new OpenAI({
      baseURL,
      apiKey,
      maxRetries: 0,
      // Bun shares idle connections between clients, and speaches closes one without notice after
      // a failed transcription: a sentence sent on it, the request to repeat above all, is lost.
      fetchOptions: { keepalive: false },
      ...(send ? { fetch: send } : {}),
    })
    super({ client, model })
    this.client = client
    this.voice = voice
    this.sampleRateHz = sampleRateHz
  }

  override synthesize(
    text: string,
    connOptions?: APIConnectOptions,
    abortSignal?: AbortSignal
  ): openai.ChunkedStream {
    // What the plugin sends by default: its request is built from private options. Unless the
    // pipeline names a sample rate, Piper's 22,050 Hz plays as 24,000 Hz, 8.8% faster: the
    // researcher's choice.
    const speech = {
      input: text,
      model: this.model,
      voice: this.voice,
      response_format: 'pcm' as const,
      speed: 1,
      ...(this.sampleRateHz === undefined ? {} : { sample_rate: this.sampleRateHz }),
    }
    const request = this.client.audio.speech.create(speech, { signal: abortSignal })
    return new SentenceSpeech(this, text, request, connOptions, abortSignal)
  }
}
