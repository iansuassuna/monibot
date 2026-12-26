import type { APIConnectOptions } from '@livekit/agents'
import * as openai from '@livekit/agents-plugin-openai'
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

/**
 * The plugin's TTS, except that an aborted synthesis is a cancellation and not a failure.
 *
 * Cutting an answer short aborts every sentence still being synthesized, and the plugin reports
 * each one as an unrecoverable error. After more than three of them with no audio in between, the
 * SDK closes the voice session and MoniBot leaves the call.
 */
export class TutorTts extends openai.TTS {
  private readonly client: OpenAI

  constructor({ baseURL, model }: { baseURL: string; model: string }) {
    const client = new OpenAI({
      baseURL,
      apiKey: 'local',
      maxRetries: 0,
      // Bun shares idle connections between clients, and speaches closes one without notice after
      // a failed transcription: a sentence sent on it, the request to repeat above all, is lost.
      fetchOptions: { keepalive: false },
    })
    super({ client, model })
    this.client = client
  }

  override synthesize(
    text: string,
    connOptions?: APIConnectOptions,
    abortSignal?: AbortSignal
  ): openai.ChunkedStream {
    const request = this.client.audio.speech.create(
      // What the plugin sends by default: its request is built from private options.
      { input: text, model: this.model, voice: 'alloy', response_format: 'pcm', speed: 1 },
      { signal: abortSignal }
    )
    return new SentenceSpeech(this, text, request, connOptions, abortSignal)
  }
}
