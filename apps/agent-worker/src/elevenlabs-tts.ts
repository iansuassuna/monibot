import { type APIConnectOptions, AudioByteStream, shortuuid, tts } from '@livekit/agents'
import type { AudioFrame } from '@livekit/rtc-node'
import type { PinnedFetch } from '@monibot/outbound'
import { elevenLabsSpeechRequest, SPEECH_PLAYED_HZ } from '@monibot/types'

/**
 * The SDK asks for every sentence of an answer at once, and the smallest plan does two at a time:
 * one refused sentence would lose the answer. Two are enough for the next one to be ready.
 */
const SENTENCES_AT_ONCE = 2
/** Far more than between two pieces of a sentence. Without it, a stuck one would hold the call. */
const STALL_MS = 15_000

export interface ElevenLabsTtsSettings {
  endpoint: string
  apiKey: string
  model: string
  voice: string
  fetch: PinnedFetch
}

/** Its message names a code of ours, never what the service said. */
export class ElevenLabsSpeechError extends Error {
  constructor(readonly code: string) {
    super(`ElevenLabs did not speak: ${code}`)
    this.name = 'ElevenLabsSpeechError'
  }
}

/** Lets a few pieces of work run together, the others in the order they came. */
class Turnstile {
  private free: number
  private readonly waiting: (() => void)[] = []

  constructor(places: number) {
    this.free = places
  }

  async enter(signal: AbortSignal): Promise<void> {
    if (this.free > 0) {
      this.free -= 1
      return
    }
    await new Promise<void>((resolve, reject) => {
      const enter = () => {
        signal.removeEventListener('abort', giveUp)
        resolve()
      }
      const giveUp = () => {
        this.waiting.splice(this.waiting.indexOf(enter), 1)
        reject(signal.reason)
      }
      signal.addEventListener('abort', giveUp, { once: true })
      this.waiting.push(enter)
    })
  }

  leave(): void {
    const next = this.waiting.shift()
    if (next) next()
    else this.free += 1
  }
}

class ElevenLabsSpeech extends tts.ChunkedStream {
  label = 'elevenlabs.ChunkedStream'

  constructor(
    owner: tts.TTS,
    text: string,
    private readonly settings: ElevenLabsTtsSettings,
    private readonly turnstile: Turnstile,
    connOptions?: APIConnectOptions,
    abortSignal?: AbortSignal
  ) {
    super(text, owner, connOptions, abortSignal)
  }

  /** An aborted sentence is a cancellation: as failures, a few of them would end the session. */
  protected override async run(): Promise<void> {
    const { abortSignal } = this
    if (abortSignal.aborted) return
    try {
      await this.turnstile.enter(abortSignal)
    } catch {
      return
    }
    try {
      await this.speak()
    } catch (error) {
      if (!abortSignal.aborted) throw error
    } finally {
      this.turnstile.leave()
    }
  }

  private async speak(): Promise<void> {
    const { endpoint, apiKey, model, voice, fetch: send } = this.settings
    const { url, body } = elevenLabsSpeechRequest(endpoint, { model, voice, text: this.inputText })
    const stalled = new AbortController()
    const stall = setTimeout(
      () => stalled.abort(new ElevenLabsSpeechError('timeout')),
      STALL_MS
    ).unref()
    try {
      const response = await send(url, {
        method: 'POST',
        headers: { 'xi-api-key': apiKey, 'content-type': 'application/json' },
        body,
        signal: AbortSignal.any([this.abortSignal, stalled.signal]),
        keepalive: false,
      })
      if (!response.ok) {
        await response.body?.cancel()
        throw new ElevenLabsSpeechError(`http_${response.status}`)
      }
      await this.play(response, () => stall.refresh())
    } catch (error) {
      throw stalled.signal.aborted ? stalled.signal.reason : error
    } finally {
      clearTimeout(stall)
    }
  }

  /** Each piece goes to the call as it arrives; only the last one says that it is the last. */
  private async play(response: Response, onPiece: () => void): Promise<void> {
    const requestId = shortuuid()
    const pcm = new AudioByteStream(SPEECH_PLAYED_HZ, 1)
    let held: AudioFrame | undefined
    const put = (frame: AudioFrame | undefined, final: boolean) => {
      if (frame) this.queue.put({ requestId, segmentId: requestId, frame, final })
    }
    const hold = (frames: AudioFrame[]) => {
      for (const frame of frames) {
        put(held, false)
        held = frame
      }
    }
    for await (const piece of response.body ?? []) {
      onPiece()
      hold(pcm.write(piece))
    }
    hold(pcm.flush())
    if (!held) throw new ElevenLabsSpeechError('no_audio')
    put(held, true)
  }
}

/** ElevenLabs' voices, whose audio arrives while the sentence is still being made. */
export class ElevenLabsTts extends tts.TTS {
  label = 'elevenlabs.TTS'
  private readonly turnstile = new Turnstile(SENTENCES_AT_ONCE)

  constructor(private readonly settings: ElevenLabsTtsSettings) {
    super(SPEECH_PLAYED_HZ, 1, { streaming: false })
  }

  override get model(): string {
    return this.settings.model
  }

  override get provider(): string {
    return new URL(this.settings.endpoint).host
  }

  override synthesize(
    text: string,
    connOptions?: APIConnectOptions,
    abortSignal?: AbortSignal
  ): tts.ChunkedStream {
    return new ElevenLabsSpeech(this, text, this.settings, this.turnstile, connOptions, abortSignal)
  }

  override stream(): tts.SynthesizeStream {
    throw new Error('Sentences are asked for one by one')
  }
}
