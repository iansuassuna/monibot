import { beforeEach, describe, expect, test } from 'bun:test'
import { useSessionDraftStore } from './session-draft-store'

const store = useSessionDraftStore.getState
const input = { title: 'Laços', ragEnabled: false, avatarEnabled: true }

describe('request id of a new session', () => {
  beforeEach(() => store().discard())

  test('sending the same content again keeps it: the first attempt may have worked', () => {
    expect(store().requestIdFor({ ...input })).toBe(store().requestIdFor(input))
  })
  test('another title or condition is another session', () => {
    const first = store().requestIdFor(input)
    expect(store().requestIdFor({ ...input, ragEnabled: true })).not.toBe(first)
  })
  test('a session equal to the one just created is a new one', () => {
    const first = store().requestIdFor(input)
    store().discard()
    expect(store().requestIdFor(input)).not.toBe(first)
  })
})
