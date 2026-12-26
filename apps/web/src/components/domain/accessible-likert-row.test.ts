import { describe, expect, test } from 'bun:test'
import { LIKERT_MAX, LIKERT_MIN } from '@monibot/types'
import {
  buildLikertErrorSummary,
  buildLikertOptions,
  likertItemAnchorId,
  likertOptionInputId,
} from './accessible-likert-row'

describe('buildLikertOptions', () => {
  test('generates all 5 explicit Portuguese Likert anchors from 1 to 5', () => {
    const options = buildLikertOptions()

    expect(options).toHaveLength(LIKERT_MAX - LIKERT_MIN + 1)
    expect(options[0]).toEqual({ point: 1, label: 'Discordo totalmente' })
    expect(options[2]).toEqual({ point: 3, label: 'Neutro' })
    expect(options[4]).toEqual({ point: 5, label: 'Concordo totalmente' })
  })
})

describe('likertItemAnchorId and likertOptionInputId', () => {
  test('builds stable deterministic anchor and option IDs for focus navigation', () => {
    expect(likertItemAnchorId('susAnswers', 0)).toBe('eval-susAnswers-0')
    expect(likertOptionInputId('eval-susAnswers-0', 1)).toBe('eval-susAnswers-0-opt-1')
    expect(likertItemAnchorId('avatarNaturalnessScore')).toBe('eval-avatarNaturalnessScore')
  })
})

describe('buildLikertErrorSummary', () => {
  test('lists only unanswered items in order with their anchor and first-option focus target', () => {
    const statements = ['Primeira afirmação.', 'Segunda afirmação.', 'Terceira afirmação.']
    const values: readonly (number | undefined)[] = [4, undefined, undefined]

    const entries = buildLikertErrorSummary('susAnswers', statements, values, true)

    expect(entries).toEqual([
      {
        anchorId: 'eval-susAnswers-1',
        focusTargetId: 'eval-susAnswers-1-opt-1',
        label: 'Item 2: Segunda afirmação.',
      },
      {
        anchorId: 'eval-susAnswers-2',
        focusTargetId: 'eval-susAnswers-2-opt-1',
        label: 'Item 3: Terceira afirmação.',
      },
    ])
  })

  test('returns an empty list when every item in the step is answered', () => {
    const statements = ['Afirmação A', 'Afirmação B']
    const values: readonly (number | undefined)[] = [1, 5]

    expect(buildLikertErrorSummary('tamPerceivedUsefulnessAnswers', statements, values)).toEqual([])
  })

  test('omits numeric prefix when numbered is false', () => {
    const entries = buildLikertErrorSummary(
      'tamPerceivedEaseOfUseAnswers',
      ['Foi fácil interagir.'],
      [undefined],
      false
    )

    expect(entries).toEqual([
      {
        anchorId: 'eval-tamPerceivedEaseOfUseAnswers-0',
        focusTargetId: 'eval-tamPerceivedEaseOfUseAnswers-0-opt-1',
        label: 'Foi fácil interagir.',
      },
    ])
  })
})
