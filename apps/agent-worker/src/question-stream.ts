import { ReadableStream } from 'node:stream/web'
import { normalizeLanguage, stt, type VAD, VADEventType } from '@livekit/agents'
import type { AudioFrame } from '@livekit/rtc-node'
import { createLogger } from '@monibot/logger'
import type { LiveTranscriber, LiveTranscription } from './live-transcriber'
import {
  type Caption,
  type PendingSpeech,
  type Question,
  QuestionAssembler,
  type SpeechPhase,
} from './question-assembler'

const logger = createLogger('QuestionStream')

/**
 * A stuck speech server would otherwise hold the answer being played, and everything the student
 * says next, for the client's default of 10 minutes.
 */
const TRANSCRIPTION_TIMEOUT_MS = 30_000

/** What transcribes: each stretch of speech after its end, or while it is spoken. */
export type Recognizer =
  | { mode: 'batch'; stt: stt.STT }
  | { mode: 'streaming'; transcriber: LiveTranscriber }

interface QuestionStreamOptions {
  vad: VAD
  recognizer: Recognizer
  language: string
  /** See `QuestionAssembler`. */
  onResumed: () => void
  /** See `SpeechPhase`. */
  onPhase: (phase: SpeechPhase) => void
  /** See `QuestionAssembler`. */
  onCaption?: (caption: Caption) => void
  transcriptionTimeoutMs?: number
}

/** A stretch of speech being transcribed as it is spoken. */
interface LiveSpeechInProgress {
  transcription: LiveTranscription
  abort: AbortController
  firstPartialMs: number | null
}

/**
 * The agent's speech-to-text node. It replaces the SDK's adapter for non-streaming models, which
 * reports each utterance as soon as it is transcribed, without telling that others are waiting.
 */
export class QuestionStream {
  private readonly assembler: QuestionAssembler
  private emit: (question: Question) => void = () => {}

  constructor(private readonly options: QuestionStreamOptions) {
    this.assembler = new QuestionAssembler({
      onComplete: (question) => this.emit(question),
      onResumed: options.onResumed,
      onPhase: options.onPhase,
      // Whisper's words come only after the speech, with the question.
      onCaption: options.recognizer.mode === 'streaming' ? options.onCaption : undefined,
    })
  }

  /** The question to answer now; `undefined` while the student has not finished it. */
  take(): Question | undefined {
    return this.assembler.take()
  }

  /** See `QuestionAssembler.release`. */
  release(): void {
    this.assembler.release()
  }

  /** See `QuestionAssembler.reset`. */
  reset(): void {
    this.assembler.reset()
  }

  /**
   * Whether the request in progress transcribes words from before `reset`. The SDK reports the
   * metrics of a request before its text is handed over, so they can be told apart by this.
   */
  get isDropping(): boolean {
    return this.assembler.isDropping
  }

  /** One final transcript per complete question. */
  listen(
    audio: ReadableStream<AudioFrame> | AsyncIterable<AudioFrame>
  ): ReadableStream<stt.SpeechEvent> {
    const vadStream = this.options.vad.stream()
    const abort = new AbortController()

    const forwardAudio = async () => {
      for await (const frame of audio) {
        if (abort.signal.aborted) return
        vadStream.pushFrame(frame)
      }
      if (!abort.signal.aborted) vadStream.endInput()
    }

    const transcribeSpeech = async () => {
      const { recognizer } = this.options
      let queue = Promise.resolve()
      let live: LiveSpeechInProgress | undefined
      for await (const event of vadStream) {
        if (event.type === VADEventType.INFERENCE_DONE) {
          for (const frame of event.frames) live?.transcription.push(frame)
        }
        if (event.type === VADEventType.START_OF_SPEECH) {
          const speech = this.assembler.onSpeechStart()
          if (recognizer.mode === 'batch') continue
          const startedAt = Date.now() - event.speechDuration
          live = this.startLive(recognizer.transcriber, speech, startedAt, abort.signal)
          // They reach back to a little before the speech. The next ones come as inferences.
          for (const frame of event.frames) live.transcription.push(frame)
        }
        if (event.type !== VADEventType.END_OF_SPEECH) continue
        const endedAt = Date.now() - event.silenceDuration - event.inferenceDuration
        this.assembler.onSpeechEnd()
        const settle =
          recognizer.mode === 'batch'
            ? () => this.transcribe(recognizer.stt, event.frames, endedAt, abort.signal)
            : live && this.finishLive(live, endedAt, abort.signal)
        live = undefined
        if (settle) queue = queue.then(settle)
      }
      await queue
    }

    return new ReadableStream<stt.SpeechEvent>({
      start: (controller) => {
        this.emit = ({ transcript, endedAt }) => {
          if (abort.signal.aborted) return
          controller.enqueue({
            type: stt.SpeechEventType.FINAL_TRANSCRIPT,
            alternatives: [
              {
                text: transcript,
                language: normalizeLanguage(this.options.language),
                startTime: 0,
                endTime: 0,
                confidence: 0,
              },
            ],
            speechEndTime: endedAt,
          })
        }
        Promise.all([forwardAudio(), transcribeSpeech()]).then(
          () => {
            if (!abort.signal.aborted) controller.close()
          },
          (error: unknown) => {
            if (!abort.signal.aborted) controller.error(error)
          }
        )
      },
      cancel: () => {
        abort.abort()
        vadStream.close()
      },
    })
  }

  private startLive(
    transcriber: LiveTranscriber,
    speech: PendingSpeech,
    startedAt: number,
    signal: AbortSignal
  ): LiveSpeechInProgress {
    const abort = new AbortController()
    const live: LiveSpeechInProgress = {
      abort,
      firstPartialMs: null,
      transcription: transcriber.start({
        signal: AbortSignal.any([signal, abort.signal]),
        onPartial: (text) => {
          if (text) live.firstPartialMs ??= Math.max(0, Date.now() - startedAt)
          this.assembler.onPartial(speech, text)
        },
      }),
    }
    return live
  }

  /** Asks for the final text at once. What it returns hands it over, when its turn comes. */
  private finishLive(
    { transcription, abort, firstPartialMs }: LiveSpeechInProgress,
    endedAt: number,
    signal: AbortSignal
  ): () => Promise<void> {
    const { transcriptionTimeoutMs = TRANSCRIPTION_TIMEOUT_MS } = this.options
    const timer = setTimeout(
      () => abort.abort(new DOMException('No final text in time', 'TimeoutError')),
      transcriptionTimeoutMs
    )
    const finished = transcription.finish().finally(() => clearTimeout(timer))
    // The failure is told when its turn comes, maybe after another speech is settled.
    finished.catch(() => undefined)
    return () =>
      this.settle(
        finished.then((text) => text && { text, endedAt, live: { firstPartialMs } }),
        signal
      )
  }

  private transcribe(
    model: stt.STT,
    frames: AudioFrame[],
    endedAt: number,
    signal: AbortSignal
  ): Promise<void> {
    const { transcriptionTimeoutMs = TRANSCRIPTION_TIMEOUT_MS } = this.options
    const timeout = AbortSignal.timeout(transcriptionTimeoutMs)
    const heard = model.recognize(frames, AbortSignal.any([signal, timeout])).then((event) => {
      const text = event.alternatives?.[0]?.text.trim()
      return text ? { text, endedAt } : undefined
    })
    return this.settle(heard, signal)
  }

  /** Every speech that ended is settled once, in the order they were spoken. */
  private async settle(
    heard: Promise<Parameters<QuestionAssembler['onTranscribed']>[0] | ''>,
    signal: AbortSignal
  ): Promise<void> {
    try {
      this.assembler.onTranscribed((await heard) || undefined)
    } catch (error) {
      // The voice session is closing: nothing was lost that anyone still waits for.
      if (signal.aborted) return this.assembler.onTranscribed(undefined)
      logger.error('Transcription failed; utterance lost', { error })
      this.assembler.onTranscribed('lost')
    }
  }
}
