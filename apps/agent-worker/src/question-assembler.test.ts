import { describe, expect, test } from 'bun:test'
import {
  type Caption,
  type Question,
  QuestionAssembler,
  type SpeechPhase,
} from './question-assembler'

function createAssembler() {
  const complete: Question[] = []
  const phases: SpeechPhase[] = []
  let resumed = 0
  const assembler = new QuestionAssembler({
    onComplete: (question) => complete.push(question),
    onResumed: () => {
      resumed++
    },
    onPhase: (phase) => phases.push(phase),
  })
  const speak = () => {
    assembler.onSpeechStart()
    assembler.onSpeechEnd()
  }
  return { assembler, complete, phases, speak, resumedCount: () => resumed }
}

describe('QuestionAssembler', () => {
  test('a question without pauses is complete as soon as it is transcribed', () => {
    const { assembler, complete, speak } = createAssembler()
    speak()
    expect(assembler.take()).toBeUndefined()
    assembler.onTranscribed({ text: 'O que é um laço?', endedAt: 1_000 })
    expect(complete).toEqual([{ transcript: 'O que é um laço?', endedAt: 1_000 }])
    expect(assembler.take()).toEqual({ transcript: 'O que é um laço?', endedAt: 1_000 })
  })

  test('live transcription: the wait ends with the last text, and the first words count once', () => {
    let now = 0
    const complete: Question[] = []
    const assembler = new QuestionAssembler({
      onComplete: (question) => complete.push(question),
      onResumed: () => {},
      onPhase: () => {},
      now: () => now,
    })
    const say = (endedAt: number, settledAt: number, firstPartialMs: number | null, text = 'a') => {
      assembler.onSpeechStart()
      assembler.onSpeechEnd()
      now = settledAt
      assembler.onTranscribed(text ? { text, endedAt, live: { firstPartialMs } } : undefined)
    }
    say(1_000, 1_700, null)
    expect(complete.at(-1)?.live).toEqual({ firstPartialMs: null, finalizationMs: 700 })
    // Taken back and completed: both measurements are of the whole question.
    assembler.take()
    say(3_000, 3_900, 450)
    say(5_000, 5_600, 300)
    now = 9_000
    expect(assembler.take()?.live).toEqual({ firstPartialMs: 450, finalizationMs: 600 })
  })

  test('slow transcription: pieces still queued hold the question, which ends with the last one', () => {
    const { assembler, complete, speak } = createAssembler()
    speak()
    speak()
    speak()
    assembler.onTranscribed({ text: 'Tenho uma dúvida', endedAt: 1_000 })
    assembler.onTranscribed({ text: 'sobre o while', endedAt: 3_000 })
    expect(complete).toEqual([])
    assembler.onTranscribed({ text: 'que nunca termina', endedAt: 5_000 })
    expect(complete).toEqual([
      { transcript: 'Tenho uma dúvida sobre o while que nunca termina', endedAt: 5_000 },
    ])
  })

  test('a piece transcribed while the student is speaking again waits for the rest', () => {
    const { assembler, complete } = createAssembler()
    assembler.onSpeechStart()
    assembler.onSpeechEnd()
    assembler.onSpeechStart()
    assembler.onTranscribed({ text: 'Tenho uma dúvida', endedAt: 1_000 })
    expect(complete).toEqual([])
    expect(assembler.take()).toBeUndefined()
    assembler.onSpeechEnd()
    assembler.onTranscribed({ text: 'sobre o while', endedAt: 3_000 })
    expect(complete.map((question) => question.transcript)).toEqual([
      'Tenho uma dúvida sobre o while',
    ])
  })

  test('speaking again before the answer starts takes the question back and completes it', () => {
    const { assembler, complete, speak, resumedCount } = createAssembler()
    speak()
    assembler.onTranscribed({ text: 'Tenho uma dúvida', endedAt: 1_000 })
    assembler.take()
    speak()
    expect(resumedCount()).toBe(1)
    assembler.onTranscribed({ text: 'sobre o while', endedAt: 3_000 })
    expect(complete.at(-1)).toEqual({
      transcript: 'Tenho uma dúvida sobre o while',
      endedAt: 3_000,
    })
  })

  test('a noise that took the question back still gets it answered, timed from the real speech', () => {
    const { assembler, complete, speak } = createAssembler()
    speak()
    assembler.onTranscribed({ text: 'O que é um laço?', endedAt: 1_000 })
    assembler.take()
    speak()
    assembler.onTranscribed(undefined)
    expect(complete).toHaveLength(2)
    expect(complete.at(-1)).toEqual({ transcript: 'O que é um laço?', endedAt: 1_000 })
  })

  test('noise alone is no question', () => {
    const { assembler, complete, speak } = createAssembler()
    speak()
    assembler.onTranscribed(undefined)
    expect(complete).toEqual([])
    expect(assembler.take()).toBeUndefined()
  })

  test('talking over an answer that already started is a new question', () => {
    const { assembler, complete, speak, resumedCount } = createAssembler()
    speak()
    assembler.onTranscribed({ text: 'O que é um laço?', endedAt: 1_000 })
    assembler.take()
    assembler.release()
    speak()
    assembler.onTranscribed({ text: 'E uma função?', endedAt: 9_000 })
    expect(resumedCount()).toBe(0)
    expect(complete.at(-1)).toEqual({ transcript: 'E uma função?', endedAt: 9_000 })
  })

  test('an older answer playing again does not lose the question being spoken over it', () => {
    const { assembler, complete, speak } = createAssembler()
    speak()
    speak()
    assembler.onTranscribed({ text: 'Tenho uma dúvida', endedAt: 1_000 })
    assembler.release()
    assembler.onTranscribed({ text: 'sobre o while', endedAt: 3_000 })
    expect(complete.map((question) => question.transcript)).toEqual([
      'Tenho uma dúvida sobre o while',
    ])
  })

  test('words said before the student left do not join the question asked on return', () => {
    const { assembler, complete, speak } = createAssembler()
    speak()
    assembler.onSpeechStart()
    assembler.onTranscribed({ text: 'Professor, no meu código', endedAt: 1_000 })
    assembler.release()
    assembler.reset()
    // The call's audio only ends that speech once it is back.
    assembler.onSpeechEnd()
    assembler.onTranscribed({ text: 'tem um', endedAt: 2_000 })
    expect(complete).toEqual([])
    speak()
    assembler.onTranscribed({ text: 'O que é uma lista?', endedAt: 90_000 })
    expect(complete.map((question) => question.transcript)).toEqual(['O que é uma lista?'])
  })

  test('a transcription still queued when the student returns is dropped, not the next one', () => {
    const { assembler, complete, resumedCount, speak } = createAssembler()
    speak()
    assembler.reset()
    speak()
    assembler.onTranscribed({ text: 'Professor, no meu código', endedAt: 1_000 })
    assembler.onTranscribed({ text: 'O que é uma lista?', endedAt: 9_000 })
    expect(resumedCount()).toBe(0)
    expect(complete.map((question) => question.transcript)).toEqual(['O que é uma lista?'])
  })

  test('phases follow the student: pieces still queued keep the question being transcribed', () => {
    const { assembler, phases, speak } = createAssembler()
    speak()
    speak()
    assembler.onTranscribed({ text: 'Tenho uma dúvida', endedAt: 1_000 })
    expect(phases).toEqual(['speaking', 'transcribing', 'speaking', 'transcribing'])
    assembler.onTranscribed({ text: 'sobre o while', endedAt: 3_000 })
    expect(phases.at(-1)).toBe('asked')
  })

  test('phases: a piece transcribed while the student speaks changes nothing', () => {
    const { assembler, phases, speak } = createAssembler()
    speak()
    assembler.onSpeechStart()
    assembler.onTranscribed(undefined)
    expect(phases).toEqual(['speaking', 'transcribing', 'speaking'])
  })

  test('phases: noise alone ends in silence, noise after a question does not', () => {
    const noise = createAssembler()
    noise.speak()
    noise.assembler.onTranscribed(undefined)
    expect(noise.phases.at(-1)).toBe('silent')

    const question = createAssembler()
    question.speak()
    question.assembler.onTranscribed({ text: 'O que é um laço?', endedAt: 1_000 })
    question.assembler.take()
    question.speak()
    question.assembler.onTranscribed(undefined)
    expect(question.phases.at(-1)).toBe('asked')
  })

  test('a question whose transcription failed is lost, which is not the same as noise', () => {
    const { assembler, complete, phases, speak } = createAssembler()
    speak()
    assembler.onTranscribed('lost')
    expect(complete).toEqual([])
    expect(assembler.take()).toBeUndefined()
    expect(phases.at(-1)).toBe('lost')
    speak()
    assembler.onTranscribed(undefined)
    expect(phases.at(-1)).toBe('silent')
  })

  test('the loss is told only once everything said was transcribed', () => {
    const { assembler, phases, speak } = createAssembler()
    speak()
    speak()
    assembler.onTranscribed('lost')
    expect(phases).not.toContain('lost')
    assembler.onTranscribed(undefined)
    expect(phases.at(-1)).toBe('lost')
  })

  test('a question that lost a piece is marked, until the next one', () => {
    const { assembler, speak } = createAssembler()
    speak()
    speak()
    assembler.onTranscribed({ text: 'Por que o while', endedAt: 1_000 })
    assembler.onTranscribed('lost')
    expect(assembler.take()).toEqual({
      transcript: 'Por que o while',
      endedAt: 1_000,
      incomplete: true,
    })
    assembler.release()
    speak()
    assembler.onTranscribed({ text: 'O que é uma lista?', endedAt: 9_000 })
    expect(assembler.take()).toEqual({ transcript: 'O que é uma lista?', endedAt: 9_000 })
  })

  test('words lost from before the student returned are not asked for again', () => {
    const { assembler, phases, speak } = createAssembler()
    speak()
    assembler.reset()
    assembler.onTranscribed('lost')
    expect(phases).not.toContain('lost')
  })
})

describe('QuestionAssembler caption', () => {
  /** `[final words|words that may change]`, and `…` while some have not come. */
  const render = ({ text, confirmedLength, awaitingWords }: Caption) =>
    `${text.slice(0, confirmedLength)}|${text.slice(confirmedLength)}${awaitingWords ? '…' : ''}`

  function createCaptioned() {
    const log: string[] = []
    const assembler = new QuestionAssembler({
      onComplete: () => {},
      onResumed: () => log.push('resumed'),
      onPhase: (phase) => log.push(phase),
      onCaption: (caption) => log.push(render(caption)),
    })
    const captions = () => log.filter((entry) => entry.includes('|'))
    return { assembler, log, captions }
  }

  test('its place shows before the first word, and before the page is told of the speech', () => {
    const { assembler, log } = createCaptioned()
    const speech = assembler.onSpeechStart()
    expect(log).toEqual(['|…', 'speaking'])
    assembler.onPartial(speech, 'O que')
    expect(log.at(-1)).toBe('|O que')
  })

  test('only the words of a settled stretch are final', () => {
    const { assembler, captions } = createCaptioned()
    const first = assembler.onSpeechStart()
    assembler.onPartial(first, 'O que é um')
    assembler.onSpeechEnd()
    const second = assembler.onSpeechStart()
    assembler.onPartial(second, 'ou uma')
    // The end of the first stretch arrives while the second is being spoken, and corrects it.
    assembler.onPartial(first, 'O que é um laço')
    assembler.onTranscribed({ text: 'O que é um laço', endedAt: 1 })
    assembler.onPartial(second, 'ou uma lista')
    expect(captions()).toEqual([
      '|…',
      '|O que é um',
      '|O que é um…',
      '|O que é um ou uma',
      '|O que é um laço ou uma',
      'O que é um laço| ou uma',
      'O que é um laço| ou uma lista',
    ])
  })

  test('a question that goes on keeps its final words, once it is known to go on', () => {
    const { assembler, log } = createCaptioned()
    assembler.onSpeechStart()
    assembler.onSpeechEnd()
    assembler.onTranscribed({ text: 'O que é', endedAt: 1 })
    assembler.take()
    log.length = 0
    assembler.onSpeechStart()
    expect(log).toEqual(['speaking', 'resumed', 'O que é|…'])
  })

  test('noise and lost words leave the page, even when no word had come', () => {
    for (const outcome of [undefined, 'lost'] as const)
      for (const partial of ['', 'hum']) {
        const { assembler, captions } = createCaptioned()
        assembler.onPartial(assembler.onSpeechStart(), partial)
        assembler.onSpeechEnd()
        assembler.onTranscribed(outcome)
        expect(captions().at(-1)).toBe('|')
      }
  })

  test('nothing said before the student left comes back, not even a late partial', () => {
    const { assembler, captions } = createCaptioned()
    const before = assembler.onSpeechStart()
    assembler.onPartial(before, 'Professor')
    assembler.onSpeechEnd()
    assembler.reset()
    assembler.onPartial(before, 'Professor, no meu código')
    const after = assembler.onSpeechStart()
    assembler.onPartial(after, 'Oi')
    assembler.onTranscribed({ text: 'Professor, no meu código', endedAt: 1 })
    expect(captions()).toEqual(['|…', '|Professor', '|', '|…', '|Oi'])
  })
})
