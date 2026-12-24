import { describe, expect, mock, test } from 'bun:test'
import { llm } from '@livekit/agents'
import type { TutoringSession } from '@monibot/types'
import type { AgentStatePublisher } from './agent-state-publisher'
import type { Question } from './question-assembler'
import type { QuestionStream } from './question-stream'
import { TurnTracker } from './turn-tracker'

// It reads the worker's environment, which a unit test does not have.
mock.module('./api-client', () => ({ retrieveChunks: () => Promise.reject(new Error('unused')) }))
const { TutorAgent } = await import('./tutor-agent')

function createCall() {
  let question: Question | undefined
  const tracker = new TurnTracker({
    sessionId: 's',
    ragEnabled: false,
    onValid: () => {},
    onDiscarded: () => {},
  })
  const tutor = new TutorAgent({
    session: { id: 's', ragEnabled: false } as TutoringSession,
    publisher: { state: 'idle', publish: () => {} } as unknown as AgentStatePublisher,
    tracker,
    questions: { take: () => question, release: () => {} } as unknown as QuestionStream,
    onSources: () => {},
  })
  const history = new llm.ChatContext()
  /** Asks as the SDK does, which keeps every message; returns what the LLM gets as history. */
  const ask = async (transcript: string) => {
    question = { transcript, endedAt: 1_000 }
    const message = llm.ChatMessage.create({ role: 'user', content: transcript })
    const context = history.copy()
    await tutor.onUserTurnCompleted(context, message)
    history.items.push(message)
    return context.items.map((item) => (item.type === 'message' ? item.textContent : ''))
  }
  const resume = () => {
    tracker.onQuestionResumed()
    tutor.onQuestionResumed()
  }
  return { tracker, ask, resume }
}

describe('TutorAgent', () => {
  test('the LLM never sees part of a question that was completed afterwards', async () => {
    const { ask, resume } = createCall()
    await ask('Tenho uma dúvida')
    resume()
    expect(await ask('Tenho uma dúvida sobre o while')).toEqual([])
    expect(await ask('E o for?')).toEqual(['Tenho uma dúvida sobre o while'])
  })

  test('nor part of one abandoned by leaving, though the next question is a new turn', async () => {
    const { tracker, ask, resume } = createCall()
    await ask('Tenho uma dúvida')
    resume()
    tracker.onStudentLeft()
    tracker.onStudentReturned()
    expect(await ask('O que é uma lista?')).toEqual([])
  })

  test('nor when its last words were transcribed after leaving', async () => {
    const { tracker, ask, resume } = createCall()
    await ask('Tenho uma dúvida')
    resume()
    tracker.onStudentLeft()
    await ask('Tenho uma dúvida sobre').catch(() => {})
    tracker.onStudentReturned()
    expect(await ask('O que é uma lista?')).toEqual([])
  })
})
