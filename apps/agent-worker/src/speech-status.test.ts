import { describe, expect, test } from 'bun:test'
import type { AgentState } from '@monibot/types'
import { SpeechStatus } from './speech-status'

const DELAY_MS = 20
const afterDelay = () => new Promise((resolve) => setTimeout(resolve, DELAY_MS * 2))

function createStatus(initial: AgentState = 'idle') {
  const published: AgentState[] = []
  const publisher = {
    state: initial,
    publish({ state }: { state: AgentState }) {
      publisher.state = state
      published.push(state)
    },
  }
  return { status: new SpeechStatus(publisher, DELAY_MS), publisher, published }
}

describe('SpeechStatus', () => {
  test('a slow transcription is shown once the student stops speaking', async () => {
    const { status, published } = createStatus()
    status.onPhase('speaking')
    status.onPhase('transcribing')
    expect(published).toEqual(['listening'])
    await afterDelay()
    expect(published).toEqual(['listening', 'understanding'])
  })

  test('a transcription that ends at once never flashes on the screen', async () => {
    const { status, published } = createStatus()
    status.onPhase('speaking')
    status.onPhase('transcribing')
    status.onPhase('asked')
    await afterDelay()
    expect(published).toEqual(['listening'])
  })

  test('a student who goes on speaking is being listened to, not waited for', async () => {
    const { status, published } = createStatus()
    status.onPhase('speaking')
    status.onPhase('transcribing')
    status.onPhase('speaking')
    await afterDelay()
    expect(published.at(-1)).toBe('listening')
    expect(published).not.toContain('understanding')
  })

  test('noise leaves nothing to answer: back to waiting', async () => {
    const { status, published } = createStatus()
    status.onPhase('speaking')
    status.onPhase('transcribing')
    await afterDelay()
    status.onPhase('silent')
    expect(published).toEqual(['listening', 'understanding', 'idle'])
  })

  test('an answer that plays on after a noise keeps its own status', async () => {
    const { status, publisher, published } = createStatus('speaking')
    status.onPhase('speaking')
    publisher.publish({ state: 'speaking' })
    status.onPhase('transcribing')
    await afterDelay()
    status.onPhase('silent')
    expect(published).toEqual(['listening', 'speaking'])
  })

  test('a student who left is not waited for', async () => {
    const { status, publisher, published } = createStatus()
    status.onPhase('speaking')
    publisher.publish({ state: 'idle' })
    status.onPhase('transcribing')
    await afterDelay()
    expect(published).toEqual(['listening', 'idle'])
  })

  test('a lost question does not leave the page waiting', async () => {
    const { status, published } = createStatus()
    status.onPhase('speaking')
    status.onPhase('transcribing')
    await afterDelay()
    status.onPhase('lost')
    expect(published.at(-1)).toBe('idle')
  })
})
