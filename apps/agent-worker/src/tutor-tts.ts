import type { APIConnectOptions } from '@livekit/agents'
import * as openai from '@livekit/agents-plugin-openai'
import type { PinnedFetch } from '@monibot/outbound'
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

  constructor({ baseURL, apiKey, model, voice, fetch: send }: TutorTtsSettings) {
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
  }

  override synthesize(
    text: string,
    connOptions?: APIConnectOptions,
    abortSignal?: AbortSignal
  ): openai.ChunkedStream {
    // What the plugin sends by default, whose request is built from private options, and the rate it
    // plays at: PCM does not say its own, and Piper's 22,050 Hz would play 8.8% too fast. speaches
    // converts the audio; the field is its own, not OpenAI's.
    const body = {
      input: text,
      model: this.model,
      voice: this.voice,
      response_format: 'pcm' as const,
      speed: 1,
      sample_rate: this.sampleRate,
    }
    const request = this.client.audio.speech.create(body, { signal: abortSignal })
    return new SentenceSpeech(this, text, request, connOptions, abortSignal)
  }
}
