import { ReadableStream } from 'node:stream/web'
import { normalizeLanguage, stt, type VAD, VADEventType } from '@livekit/agents'
import type { AudioFrame } from '@livekit/rtc-node'
import { createLogger } from '@monibot/logger'
import { type Question, QuestionAssembler, type SpeechPhase } from './question-assembler'

const logger = createLogger('QuestionStream')

/**
 * A stuck speech server would otherwise hold the answer being played, and everything the student
 * says next, for the client's default of 10 minutes.
 */
const TRANSCRIPTION_TIMEOUT_MS = 30_000

interface QuestionStreamOptions {
  vad: VAD
  stt: stt.STT
  language: string
  /** See `QuestionAssembler`. */
  onResumed: () => void
  /** See `SpeechPhase`. */
  onPhase: (phase: SpeechPhase) => void
  /** See `QuestionAssembler`. */
  onCaption?: (text: string) => void
  transcriptionTimeoutMs?: number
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
      onCaption: options.onCaption,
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
      let queue = Promise.resolve()
      for await (const event of vadStream) {
        if (event.type === VADEventType.START_OF_SPEECH) this.assembler.onSpeechStart()
        if (event.type !== VADEventType.END_OF_SPEECH) continue
        const endedAt = Date.now() - event.silenceDuration - event.inferenceDuration
        this.assembler.onSpeechEnd()
        queue = queue.then(() => this.transcribe(event.frames, endedAt, abort.signal))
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

  private async transcribe(
    frames: AudioFrame[],
    endedAt: number,
    signal: AbortSignal
  ): Promise<void> {
    const { stt, transcriptionTimeoutMs = TRANSCRIPTION_TIMEOUT_MS } = this.options
    const timeout = AbortSignal.timeout(transcriptionTimeoutMs)
    try {
      const event = await stt.recognize(frames, AbortSignal.any([signal, timeout]))
      const text = event.alternatives?.[0]?.text.trim()
      this.assembler.onTranscribed(text ? { text, endedAt } : undefined)
    } catch (error) {
      // The voice session is closing: nothing was lost that anyone still waits for.
      if (signal.aborted) return this.assembler.onTranscribed(undefined)
      logger.error('Transcription failed; utterance lost', { error })
      this.assembler.onTranscribed('lost')
    }
  }
}
