import { describe, expect, test } from 'bun:test'
import { spokenWordsOf } from './spoken-words'

const finalWords = (text: string, confirmedLength?: number) =>
  spokenWordsOf(text, confirmedLength)
    .filter(({ confirmed }) => confirmed)
    .map(({ word }) => word.trim())

describe('spokenWordsOf', () => {
  test('the last final word counts, and the one after it does not', () => {
    expect(finalWords('O que é um laço', 'O que é'.length)).toEqual(['O', 'que', 'é'])
  })

  test('a word is not final while part of it may change', () => {
    expect(finalWords('laço, ou', 'laço'.length)).toEqual([])
  })

  test('a text that is over is final, and keeps its spaces', () => {
    expect(finalWords('O que é?')).toEqual(['O', 'que', 'é?'])
    expect(
      spokenWordsOf('O  que é?')
        .map(({ word }) => word)
        .join('')
    ).toBe('O  que é?')
  })
})
