import { beforeEach, describe, expect, test } from 'bun:test'
import type { AgentSource } from '@monibot/types'
import { useAgentStateStore } from './agent-state-store'

const SOURCE: AgentSource = {
  documentTitle: 'Aula 04',
  score: 0.5,
  excerpt: 'for (int i = 0; i < n; i++)',
  isCode: true,
}

const sourcesShown = () => useAgentStateStore.getState().sourcesShown
const speak = (at: number, sources?: AgentSource[]) =>
  useAgentStateStore.getState().applyEvent({ state: 'speaking', at, sources })

describe('sourcesShown', () => {
  beforeEach(() => useAgentStateStore.getState().reset())

  test('stays off while events carry no sources, as in every session without RAG', () => {
    expect(sourcesShown()).toBe(false)
    speak(1, [])
    speak(2)
    expect(sourcesShown()).toBe(false)
  })

  test('stays on through a later answer without sources, which still clears the list', () => {
    speak(1, [SOURCE])
    expect(sourcesShown()).toBe(true)
    speak(2, [])
    expect(sourcesShown()).toBe(true)
    expect(useAgentStateStore.getState().sources).toEqual([])
  })

  test('ignores the sources of a stale event', () => {
    speak(10, [])
    speak(9, [SOURCE])
    expect(sourcesShown()).toBe(false)
  })

  test('turns off on reset, so the next session does not start with it', () => {
    speak(1, [SOURCE])
    useAgentStateStore.getState().reset()
    expect(sourcesShown()).toBe(false)
  })
})
