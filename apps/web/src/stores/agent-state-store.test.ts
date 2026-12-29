import { beforeEach, describe, expect, test } from 'bun:test'
import type { AgentSource, StudentSpeechEvent } from '@monibot/types'
import { inlineActivityOf } from '@/lib/labels'
import { conversationOf, useAgentStateStore } from './agent-state-store'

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

describe('sourcesOpen', () => {
  const store = () => useAgentStateStore.getState()
  const answer = (at: number, turnId: string, sources: AgentSource[] = [SOURCE]) =>
    store().applyEvent({ state: 'speaking', at, turnId, sources })
  const FIRST = '00000000-0000-4000-8000-0000000000b1'
  const SECOND = '00000000-0000-4000-8000-0000000000b2'

  beforeEach(() => {
    store().reset()
    answer(1, FIRST)
  })

  test('the first sources come open', () => {
    expect(store().sourcesOpen).toBe(true)
  })

  test('hidden, the next answer with sources opens them again', () => {
    store().toggleSources()
    expect(store().sourcesOpen).toBe(false)
    answer(2, SECOND)
    expect(store().sourcesOpen).toBe(true)
  })

  test('the same answer never opens them twice, not even when the page reconnects', () => {
    store().toggleSources()
    answer(1, FIRST)
    answer(2, FIRST)
    expect(store().sourcesOpen).toBe(false)
  })

  test('an answer without sources leaves them as they were', () => {
    answer(2, SECOND, [])
    expect(store().sourcesOpen).toBe(true)
    store().toggleSources()
    answer(3, '00000000-0000-4000-8000-0000000000b3', [])
    store().applyEvent({ state: 'idle', at: 4 })
    expect(store().sourcesOpen).toBe(false)
  })

  test('a late answer does not open them', () => {
    answer(5, SECOND, [])
    store().toggleSources()
    answer(4, '00000000-0000-4000-8000-0000000000b3')
    expect(store().sourcesOpen).toBe(false)
  })
})

describe('applySpeech', () => {
  const FIRST = '00000000-0000-4000-8000-000000000001'
  const store = () => useAgentStateStore.getState()
  const texts = () => store().transcript.map(({ text }) => text)

  beforeEach(() => store().reset())

  test('one message grows and is then replaced by the final text', () => {
    store().applySpeech({ speechId: FIRST, at: 1, text: 'Pense' })
    store().applySpeech({ speechId: FIRST, at: 2, text: 'Pense em' })
    expect(texts()).toEqual(['Pense em'])
    const id = store().transcript[0]?.id
    store().applyEvent({
      state: 'idle',
      at: 3,
      speechId: FIRST,
      agentResponse: 'Pense em um laço.',
    })
    expect(store().transcript).toEqual([
      { id: id ?? '', key: id ?? '', role: 'agent', text: 'Pense em um laço.', at: 1 },
    ])
  })

  test('words that arrive late change nothing', () => {
    store().applySpeech({ speechId: FIRST, at: 2, text: 'Pense em um' })
    store().applySpeech({ speechId: FIRST, at: 1, text: 'Pense' })
    expect(texts()).toEqual(['Pense em um'])
    // Interrupted: the final text may be shorter than what was still on its way.
    store().applyEvent({ state: 'listening', at: 3, speechId: FIRST, agentResponse: 'Pense em' })
    store().applySpeech({ speechId: FIRST, at: 4, text: 'Pense em um laço' })
    expect(texts()).toEqual(['Pense em'])
  })

  test('an interrupted answer stays above the question that interrupted it', () => {
    store().applySpeech({ speechId: FIRST, at: 1, text: 'Pense' })
    store().applyEvent({ state: 'thinking', at: 2, turnId: 'b', studentTranscript: 'Espera' })
    store().applyEvent({
      state: 'thinking',
      at: 3,
      turnId: 'a',
      speechId: FIRST,
      agentResponse: 'Pense em',
    })
    expect(texts()).toEqual(['Pense em', 'Espera'])
  })

  test('an answer whose words never arrived still shows when it ends', () => {
    store().applyEvent({ state: 'idle', at: 1, turnId: 'a', agentResponse: 'Pense.' })
    expect(texts()).toEqual(['Pense.'])
  })
})

describe('while the student speaks', () => {
  const store = () => useAgentStateStore.getState()
  const texts = () => store().transcript.map(({ text }) => text)
  const activity = () => inlineActivityOf(store())
  const TURN = '00000000-0000-4000-8000-00000000000a'

  beforeEach(() => {
    store().reset()
    store().applyPresence(true)
  })

  test('the line follows the question from the speech to the answer', () => {
    store().applyEvent({ state: 'listening', at: 1 })
    expect(activity()).toBe('Ouvindo você…')
    store().applyEvent({ state: 'understanding', at: 2 })
    expect(activity()).toBe('Entendendo sua pergunta…')
    expect(texts()).toEqual([])
    store().applyEvent({ state: 'thinking', at: 3, turnId: TURN, studentTranscript: 'O que é?' })
    expect(activity()).toBe('Pensando na explicação…')
    expect(texts()).toEqual(['O que é?'])
    store().applyEvent({ state: 'speaking', at: 4, turnId: TURN })
    expect(activity()).toBeUndefined()
  })

  test('noise leaves nothing behind', () => {
    store().applyEvent({ state: 'listening', at: 1 })
    store().applyEvent({ state: 'idle', at: 2 })
    expect(activity()).toBeUndefined()
    expect(texts()).toEqual([])
  })

  test('a late event does not bring back a line that is over', () => {
    store().applyEvent({ state: 'speaking', at: 5 })
    store().applyEvent({ state: 'listening', at: 4 })
    expect(activity()).toBeUndefined()
  })

  test('a MoniBot that dropped out of the call is not listening', () => {
    store().applyEvent({ state: 'listening', at: 1 })
    store().applyPresence(false)
    expect(activity()).toBeUndefined()
  })
})

describe('applyStudentSpeech', () => {
  const TURN = '00000000-0000-4000-8000-0000000000a1'
  const store = () => useAgentStateStore.getState()
  const shown = () => conversationOf(store()).map(({ text, live }) => [text, live ?? false])
  const hear = (at: number, text: string, more: Partial<StudentSpeechEvent> = {}) =>
    store().applyStudentSpeech({ at, text, confirmedLength: 0, awaitingWords: false, ...more })
  const ask = (at: number, studentTranscript: string) =>
    store().applyEvent({ state: 'thinking', at, turnId: TURN, studentTranscript })

  beforeEach(() => {
    store().reset()
    store().applyPresence(true)
  })

  test('the words change in place and give way to the final question, once', () => {
    store().applyEvent({ state: 'listening', at: 1 })
    expect(inlineActivityOf(store())).toBe('Ouvindo você…')
    hear(2, 'O que é um lápis')
    hear(3, 'O que é um laço')
    expect(shown()).toEqual([['O que é um laço', true]])
    expect(inlineActivityOf(store())).toBeUndefined()
    ask(4, 'O que é um laço?')
    expect(shown()).toEqual([['O que é um laço?', false]])
    expect(inlineActivityOf(store())).toBe('Pensando na explicação…')
  })

  test('a question the student goes on with grows where it already is', () => {
    ask(1, 'O que é um laço')
    hear(2, 'O que é um laço que não para', { turnId: TURN })
    expect(shown()).toEqual([['O que é um laço que não para', true]])
    // Only noise: the question stays as it was.
    hear(3, '', { turnId: TURN })
    expect(shown()).toEqual([['O que é um laço', false]])
  })

  test('late words never come back after the question, and none outlive MoniBot', () => {
    hear(2, 'O que')
    ask(5, 'O que é?')
    hear(4, 'O que é')
    expect(shown()).toEqual([['O que é?', false]])
    hear(6, 'E o')
    store().applyPresence(false)
    expect(shown()).toEqual([['O que é?', false]])
  })

  test('the question has its place before the first word, and leaves it if nothing was said', () => {
    hear(1, '', { awaitingWords: true })
    store().applyEvent({ state: 'listening', at: 2 })
    expect(shown()).toEqual([['', true]])
    expect(inlineActivityOf(store())).toBeUndefined()
    hear(3, '')
    expect(shown()).toEqual([])
  })

  test('it is the same message from the first sign of it to the question that goes on', () => {
    const keys = () => conversationOf(store()).map(({ key }) => key)
    hear(1, '', { awaitingWords: true })
    const [first] = keys()
    hear(2, 'O que é')
    ask(3, 'O que é um laço')
    hear(4, 'O que é um laço', { turnId: TURN, confirmedLength: 15, awaitingWords: true })
    expect(keys()).toEqual([first ?? ''])
    ask(5, 'O que é um laço que não para?')
    hear(6, '', { awaitingWords: true })
    expect(keys()[0]).toBe(first ?? '')
    expect(new Set(keys()).size).toBe(2)
  })
})
