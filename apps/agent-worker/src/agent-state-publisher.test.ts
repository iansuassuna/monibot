import { describe, expect, test } from 'bun:test'
import type { AgentSpeechEvent, AgentStateEvent } from '@monibot/types'
import { AgentStatePublisher } from './agent-state-publisher'

type Request = ReturnType<typeof Promise.withResolvers<void>>

const FIRST = '00000000-0000-4000-8000-000000000001'

function createPublisher() {
  const sent: string[] = []
  const pending: Request[] = []
  const send = (label: string) => {
    sent.push(label)
    const request = Promise.withResolvers<void>()
    pending.push(request)
    return request.promise
  }
  const publisher = new AgentStatePublisher({
    sendState: ({ state, agentResponse }: AgentStateEvent) => send(agentResponse ?? state),
    sendSpeech: ({ text }: AgentSpeechEvent) => send(`…${text}`),
    sendStudentSpeech: ({ text }) => send(`aluno: ${text}`),
  })
  const settle = async (finish: (request: Request) => void) => {
    await Bun.sleep(0)
    const request = pending.shift()
    if (request) finish(request)
    await Bun.sleep(0)
  }
  return { publisher, sent, settle }
}

const HEARD = { confirmedLength: 0, awaitingWords: false }

describe('AgentStatePublisher', () => {
  test('words wait together behind a slow request, and only the newest are sent', async () => {
    const { publisher, sent, settle } = createPublisher()
    publisher.publish({ state: 'speaking' })
    for (const text of ['Pense', 'Pense em', 'Pense em um'])
      publisher.publishSpeech({ speechId: FIRST, text })
    await settle(({ resolve }) => resolve())
    expect(sent).toEqual(['speaking', '…Pense em um'])
  })

  test('words said after a state are not sent before it', async () => {
    const { publisher, sent, settle } = createPublisher()
    publisher.publishSpeech({ speechId: FIRST, text: 'Pense' })
    publisher.publish({ state: 'listening' })
    publisher.publishSpeech({ speechId: FIRST, text: 'Pense em' })
    for (let i = 0; i < 3; i++) await settle(({ resolve }) => resolve())
    expect(sent).toEqual(['…Pense', 'listening', '…Pense em'])
  })

  test('the student’s words never replace MoniBot’s, nor the end of a caption its start', async () => {
    const { publisher, sent, settle } = createPublisher()
    publisher.publish({ state: 'speaking' })
    publisher.publishSpeech({ speechId: FIRST, text: 'Pense' })
    publisher.publishStudentSpeech({ ...HEARD, text: 'Mas' })
    publisher.publishStudentSpeech({ ...HEARD, text: 'Mas e' })
    publisher.publishSpeech({ speechId: FIRST, text: 'Pense em' })
    for (let i = 0; i < 4; i++) await settle(({ resolve }) => resolve())
    expect(sent).toEqual(['speaking', '…Pense', 'aluno: Mas e', '…Pense em'])
  })

  test('words that fail to arrive do not hold the final text', async () => {
    const { publisher, sent, settle } = createPublisher()
    publisher.publishSpeech({ speechId: FIRST, text: 'Pense' })
    publisher.publish({ state: 'idle', speechId: FIRST, agentResponse: 'Pense em um laço.' })
    await settle(({ reject }) => reject(new Error('offline')))
    expect(sent).toEqual(['…Pense', 'Pense em um laço.'])
  })
})
