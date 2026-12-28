import { describe, expect, test } from 'bun:test'
import { isRepeatedTap } from './repeated-tap'

const first = { timeStamp: 1000, clientX: 300, clientY: 600, detail: 1 }

describe('isRepeatedTap', () => {
  test('the second half of a double tap, with the finger a little off', () => {
    expect(
      isRepeatedTap(first, { timeStamp: 1350, clientX: 312, clientY: 590, detail: 1 })
    ).toBeTrue()
  })

  test('a quick answer somewhere else on the page is kept', () => {
    expect(
      isRepeatedTap(first, { timeStamp: 1350, clientX: 300, clientY: 540, detail: 1 })
    ).toBeFalse()
  })

  test('a later tap in the same place is kept', () => {
    expect(isRepeatedTap(first, { ...first, timeStamp: 1501 })).toBeFalse()
  })

  test('a key press is kept: its click has no position', () => {
    expect(isRepeatedTap(first, { ...first, timeStamp: 1100, detail: 0 })).toBeFalse()
  })
})
