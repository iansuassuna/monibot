import { describe, expect, test } from 'bun:test'
import { describeRange, paginate } from './pagination'

const items = (count: number) => Array.from({ length: count }, (_, index) => index + 1)

describe('paginate', () => {
  test('the last page holds only what is left', () => {
    const page = paginate(items(43), 3, 20)
    expect(page.items).toEqual([41, 42, 43])
    expect(page).toMatchObject({ page: 3, pageCount: 3, from: 41, to: 43 })
  })

  test('a full last page is not followed by an empty one', () => {
    expect(paginate(items(40), 2, 20)).toMatchObject({ pageCount: 2, from: 21, to: 40 })
  })

  test('a list that shrank below the current page shows its last page', () => {
    expect(paginate(items(21), 3, 20)).toMatchObject({ page: 2, from: 21, to: 21 })
  })

  test('an empty list has one empty page, from which nothing can be reached', () => {
    expect(paginate([], 3, 20)).toEqual({ items: [], page: 1, pageCount: 1, from: 0, to: 0 })
  })
})

describe('describeRange', () => {
  const describeSessions = (count: number, page: number) =>
    describeRange(paginate(items(count), page, 20), count, ['sessão', 'sessões'])

  test('shows the range and the total', () => {
    expect(describeSessions(43, 1)).toBe('Exibindo 1–20 de 43 sessões')
  })

  test('has no range from an item to itself', () => {
    expect(describeSessions(21, 2)).toBe('Exibindo 21 de 21 sessões')
  })

  test('is singular for one item and has no range for none', () => {
    expect(describeSessions(1, 1)).toBe('Exibindo 1 de 1 sessão')
    expect(describeSessions(0, 1)).toBe('Exibindo 0 sessões')
  })
})
