import { describe, expect, test } from 'bun:test'
import { ReadableStream } from 'node:stream/web'
import { type stt, type VAD, VADEventType } from '@livekit/agents'
import type { SpeechPhase } from './question-assembler'
import { QuestionStream } from './question-stream'

/** A VAD that hears `count` utterances and then silence. */
function vadHearing(count: number): VAD {
  const events = Array.from({ length: count }, () => [
    { type: VADEventType.START_OF_SPEECH },
    { type: VADEventType.END_OF_SPEECH, silenceDuration: 0, inferenceDuration: 0, frames: [] },
  ]).flat()
  return {
    stream: () => ({
      async *[Symbol.asyncIterator]() {
        yield* events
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
})
