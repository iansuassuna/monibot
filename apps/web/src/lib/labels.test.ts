import { describe, expect, test } from 'bun:test'
import { sourceDetail } from './labels'

describe('sourceDetail', () => {
  test('shows nothing when nothing is known, instead of an empty line', () => {
    expect(sourceDetail({})).toBeUndefined()
  })

  test('leaves no stray separator or "p." when one part is missing', () => {
    expect(sourceDetail({ category: 'exercise_list' })).toBe('Lista de exercícios')
    expect(sourceDetail({ page: 3 })).toBe('p. 3')
  })

  test('joins type and page', () => {
    expect(sourceDetail({ category: 'lecture_slides', page: 12 })).toBe('Notas de aula · p. 12')
  })
})
