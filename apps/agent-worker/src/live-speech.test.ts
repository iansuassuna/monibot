import { describe, expect, test } from 'bun:test'
import { LiveSpeech, type SpokenText } from './live-speech'

function createSpeech({ isUnreported = false } = {}) {
  const words: SpokenText[] = []
  const ended: SpokenText[] = []
  const speech = new LiveSpeech({
    isUnreported: () => isUnreported,
    onWords: (spoken) => words.push(spoken),
    onUnreportedEnd: (spoken) => ended.push(spoken),
  })
  return { speech, words, ended }
}

describe('LiveSpeech', () => {
  test('the final text takes the id of the words already shown', () => {
    const { speech, words } = createSpeech()
    speech.onWords('Pense ')
    speech.onWords('em um laço.')
    speech.onEnd()
    expect(words.map(({ text }) => text)).toEqual(['Pense ', 'Pense em um laço.'])
    expect(new Set(words.map(({ speechId }) => speechId)).size).toBe(1)
    expect(speech.finish()).toEqual(words[1])
  })

  test('words that come after the report neither show nor join the next speech', () => {
    const { speech, words } = createSpeech()
    speech.onWords('Pense ')
    const first = speech.finish()?.speechId
    speech.onWords('em um laço.')
    speech.onEnd()
    speech.onWords('Outra ')
    expect(words.map(({ text }) => text)).toEqual(['Pense ', 'Outra '])
    expect(words[1]?.speechId).not.toBe(first)
  })

  test('a speech cut before its first word has no id, not the one before it', () => {
    const { speech } = createSpeech()
    speech.onWords('Olá!')
    speech.onEnd()
    speech.finish()
    expect(speech.finish()).toBeUndefined()
  })

  test('a repeat request ends with the words that were heard, and leaves nothing behind', () => {
    const { speech, words, ended } = createSpeech({ isUnreported: true })
    speech.onWords('Desculpe, não ')
    speech.onEnd()
    expect(ended.map(({ text }) => text)).toEqual(['Desculpe, não '])
    expect(ended[0]?.speechId).toBe(words[0]?.speechId)
    expect(speech.finish()).toBeUndefined()
  })
})
