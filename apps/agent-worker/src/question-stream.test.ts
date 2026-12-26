import { describe, expect, test } from 'bun:test'
import { ReadableStream } from 'node:stream/web'
import { type stt, type VAD, VADEventType } from '@livekit/agents'
import type { SpeechPhase } from './question-assembler'
import { QuestionStream } from './question-stream'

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

describe('QuestionStream', () => {
  test('a transcription that never ends is given up, and the next words are still heard', async () => {
    const phases: SpeechPhase[] = []
    const questions = new QuestionStream({
      vad: vadHearing(2),
      stt: stuckOnFirstRequest(),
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
      stt: {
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
      } as unknown as stt.STT,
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
        stt: { recognize } as unknown as stt.STT,
        language: 'pt',
        onResumed: () => {},
        onPhase: (phase) => phases.push(phase),
      })
      for await (const _ of questions.listen(new ReadableStream({ start: (c) => c.close() })));
      return phases.at(-1)
    }
    expect(await lastPhase(() => Promise.reject(new Error('503')))).toBe('lost')
    expect(await lastPhase(async () => ({ alternatives: [{ text: ' ' }] }))).toBe('silent')
  })
})
