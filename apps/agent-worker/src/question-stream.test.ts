import { describe, expect, test } from 'bun:test'
import { ReadableStream } from 'node:stream/web'
import { type stt, type VAD, VADEventType } from '@livekit/agents'
import type { LiveTranscriber } from './live-transcriber'
import type { SpeechPhase } from './question-assembler'
import { QuestionStream, type Recognizer } from './question-stream'

/** A VAD that hears `count` utterances, the last one only after `beforeLast`, and then silence. */
function vadHearing(count: number, beforeLast?: Promise<void>): VAD {
  const events = Array.from({ length: count }, () => [
    { type: VADEventType.START_OF_SPEECH },
    { type: VADEventType.END_OF_SPEECH, silenceDuration: 0, inferenceDuration: 0, frames: [] },
  ]).flat()
  return {
    stream: () => ({
      async *[Symbol.asyncIterator]() {
        yield* events.slice(0, -2)
        await beforeLast
        yield* events.slice(-2)
      },
      pushFrame: () => {},
      endInput: () => {},
      close: () => {},
    }),
  } as unknown as VAD
}

/** A speech server that accepts the first request and never answers it. */
function stuckOnFirstRequest(): stt.STT {
  let requests = 0
  return {
    recognize: (_frames: unknown, signal: AbortSignal) => {
      if (++requests > 1) return Promise.resolve({ alternatives: [{ text: 'O que é um laço?' }] })
      return new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason))
      )
    },
  } as unknown as stt.STT
}

const batch = (model: object): Recognizer => ({ mode: 'batch', stt: model as stt.STT })

describe('QuestionStream', () => {
  test('a transcription that never ends is given up, and the next words are still heard', async () => {
    const phases: SpeechPhase[] = []
    const questions = new QuestionStream({
      vad: vadHearing(2),
      recognizer: { mode: 'batch', stt: stuckOnFirstRequest() },
      language: 'pt',
      onResumed: () => {},
      onPhase: (phase) => phases.push(phase),
      transcriptionTimeoutMs: 20,
    })
    const heard: (string | undefined)[] = []
    for await (const event of questions.listen(new ReadableStream({ start: (c) => c.close() })))
      heard.push(event.alternatives?.[0]?.text)
    expect(heard).toEqual(['O que é um laço?'])
    expect(phases.at(-1)).toBe('asked')
  })

  test('the time to transcribe what was said before the student returned is not the next question’s', async () => {
    const measured: string[] = []
    const returned = Promise.withResolvers<void>()
    let requests = 0
    const questions = new QuestionStream({
      vad: vadHearing(3, returned.promise),
      recognizer: batch({
        // Like the SDK, reports the request before returning its text.
        recognize: async () => {
          const text =
            ['Professor, no meu código', 'tem um', 'O que é uma lista?'][requests++] ?? ''
          await Bun.sleep(1)
          if (requests === 1) {
            questions.reset()
            returned.resolve()
          }
          if (!questions.isDropping) measured.push(text)
          return { alternatives: [{ text }] }
        },
      }),
      language: 'pt',
      onResumed: () => {},
      onPhase: () => {},
    })
    const heard: (string | undefined)[] = []
    for await (const event of questions.listen(new ReadableStream({ start: (c) => c.close() })))
      heard.push(event.alternatives?.[0]?.text)
    expect(heard).toEqual(['O que é uma lista?'])
    expect(measured).toEqual(['O que é uma lista?'])
  })

  test('a transcription that fails is a lost question; one without words is noise', async () => {
    const lastPhase = async (recognize: () => Promise<unknown>) => {
      const phases: SpeechPhase[] = []
      const questions = new QuestionStream({
        vad: vadHearing(1),
        recognizer: batch({ recognize }),
        language: 'pt',
        onResumed: () => {},
        onPhase: (phase) => phases.push(phase),
        onCaption: () => {
          throw new Error('Whisper has no words to show before the end')
        },
      })
      for await (const _ of questions.listen(new ReadableStream({ start: (c) => c.close() })));
      return phases.at(-1)
    }
    expect(await lastPhase(() => Promise.reject(new Error('503')))).toBe('lost')
    expect(await lastPhase(async () => ({ alternatives: [{ text: ' ' }] }))).toBe('silent')
  })
})

describe('QuestionStream, live', () => {
  interface Speech {
    frames: string[]
    say: (text: string) => void
    end: ReturnType<typeof Promise.withResolvers<string>>
    isFinished: boolean
    signal: AbortSignal
  }

  /** Hears what `hear` is given, with names in place of the audio. */
  function createLive(transcriptionTimeoutMs?: number) {
    const speeches: Speech[] = []
    const transcriber: LiveTranscriber = {
      start: ({ onPartial, signal }) => {
        const speech: Speech = {
          frames: [],
          say: onPartial,
          end: Promise.withResolvers<string>(),
          isFinished: false,
          signal,
        }
        speech.end.promise.catch(() => undefined)
        speeches.push(speech)
        signal.addEventListener('abort', () => speech.end.reject(signal.reason))
        return {
          push: (frame) => speech.frames.push(frame as unknown as string),
          finish: () => {
            speech.isFinished = true
            return speech.end.promise
          },
        }
      },
    }
    const events = new TransformStream<object, object>(undefined, { highWaterMark: 100 })
    const writer = events.writable.getWriter()
    const phases: SpeechPhase[] = []
    const captions: string[] = []
    const heard: string[] = []
    const questions = new QuestionStream({
      vad: {
        stream: () => ({
          [Symbol.asyncIterator]: () => events.readable[Symbol.asyncIterator](),
          pushFrame: () => {},
          endInput: () => {},
          close: () => {},
        }),
      } as unknown as VAD,
      recognizer: { mode: 'streaming', transcriber },
      language: 'pt',
      onResumed: () => {},
      onPhase: (phase) => phases.push(phase),
      onCaption: ({ text }) => captions.push(text),
      transcriptionTimeoutMs,
    })
    const output = questions.listen(new ReadableStream({ start: (c) => c.close() }))
    const reader = output.getReader()
    const reading = (async () => {
      for (let next = await reader.read(); !next.done; next = await reader.read())
        heard.push(next.value.alternatives?.[0]?.text ?? '')
    })()
    const hear = async (type: VADEventType, frame: string, times: object = {}) => {
      await writer.write({ type, frames: [frame], ...times })
      await Bun.sleep(1)
    }
    return {
      speeches,
      phases,
      captions,
      heard,
      questions,
      reader,
      start: (frame = '') =>
        hear(VADEventType.START_OF_SPEECH, frame, { speechDuration: 100, silenceDuration: 0 }),
      infer: (frame: string) => hear(VADEventType.INFERENCE_DONE, frame),
      stop: () =>
        hear(VADEventType.END_OF_SPEECH, 'whole', { silenceDuration: 550, inferenceDuration: 0 }),
      close: async () => {
        await writer.close()
        await reading
      },
    }
  }

  test('a speech gets its own audio, from before it was noticed until its end', async () => {
    const live = createLive()
    await live.infer('ruído')
    await live.start('início')
    await live.infer('meio')
    await live.infer('fim')
    await live.stop()
    await live.infer('silêncio')
    await live.start('outra')
    expect(live.speeches.map(({ frames }) => frames)).toEqual([
      ['início', 'meio', 'fim'],
      ['outra'],
    ])
  })

  test('one question from two stretches, whose final texts arrive out of order', async () => {
    const live = createLive()
    await live.start()
    live.speeches[0]?.say('o que é')
    await live.stop()
    await live.start()
    live.speeches[1]?.say('um laço')
    await live.stop()
    live.speeches[1]?.end.resolve('um laço?')
    await Bun.sleep(5)
    expect(live.heard).toEqual([])
    live.speeches[0]?.end.resolve('O que é')
    await live.close()
    expect(live.heard).toEqual(['O que é um laço?'])
    expect(live.captions.at(0)).toBe('')
    expect(live.captions.at(-1)).toBe('O que é um laço')
    const question = live.questions.take()
    // From the start of the speech, 100 ms before it was noticed, to its first words.
    expect(question?.live?.firstPartialMs).toBeGreaterThanOrEqual(100)
    expect(question?.live?.firstPartialMs).toBeLessThan(400)
    // Counts the silence that ended the speech.
    expect(question?.live?.finalizationMs).toBeGreaterThanOrEqual(550)
  })

  test('words that came only at the end have no time to the first ones', async () => {
    const live = createLive()
    await live.start()
    live.speeches[0]?.say('')
    await live.stop()
    live.speeches[0]?.end.resolve('Oi')
    await live.close()
    expect(live.questions.take()?.live?.firstPartialMs).toBeNull()
  })

  test('a final text that never comes is a lost question, and its connection is given up', async () => {
    const live = createLive(20)
    await live.start()
    live.speeches[0]?.say('o que')
    await live.stop()
    await Bun.sleep(40)
    expect(live.phases.at(-1)).toBe('lost')
    expect(live.captions.at(-1)).toBe('')
    expect(live.speeches[0]?.signal.aborted).toBe(true)
  })

  test('a service that failed during the speech loses it only when it ends', async () => {
    const live = createLive()
    await live.start()
    live.speeches[0]?.end.reject(new Error('caiu'))
    await Bun.sleep(5)
    expect(live.phases).toEqual(['speaking'])
    await live.stop()
    expect(live.phases.at(-1)).toBe('lost')
  })

  test('closing the voice session closes what is still listening', async () => {
    const live = createLive()
    await live.start()
    await live.reader.cancel()
    expect(live.speeches[0]?.signal.aborted).toBe(true)
  })
})
