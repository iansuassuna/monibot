import { describe, expect, test } from 'bun:test'
import { SpeechPace } from './speech-pace'

const TEXT = 'x'.repeat(100)

describe('SpeechPace', () => {
  test('follows the voice that is talking, over all the sentences of the speech', () => {
    const pace = new SpeechPace()
    pace.onSentence({ speechId: 'a', charactersCount: 60, audioDurationMs: 4_000 })
    pace.onSentence({ speechId: 'a', charactersCount: 40, audioDurationMs: 4_000 })
    expect(pace.unitsOf(TEXT)).toBe(800)
  })

  test('a new speech forgets the one before it, but not on account of a word or two', () => {
    const pace = new SpeechPace()
    pace.onSentence({ speechId: 'a', charactersCount: 100, audioDurationMs: 8_000 })
    pace.onSentence({ speechId: 'b', charactersCount: 5, audioDurationMs: 900 })
    expect(pace.unitsOf(TEXT)).toBe(800)
    pace.onSentence({ speechId: 'b', charactersCount: 95, audioDurationMs: 4_100 })
    expect(pace.unitsOf(TEXT)).toBe(500)
  })

  test('audio without a duration leaves the pace alone', () => {
    const pace = new SpeechPace()
    const before = pace.unitsOf(TEXT)
    pace.onSentence({ speechId: 'a', charactersCount: 100, audioDurationMs: 0 })
    expect(pace.unitsOf(TEXT)).toBe(before)
  })
})
