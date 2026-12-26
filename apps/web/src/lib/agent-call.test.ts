import { beforeEach, describe, expect, test } from 'bun:test'
import { useAgentStateStore } from '@/stores/agent-state-store'
import { agentArrival, presenceOnCallSuccess, RecallLimit } from './agent-call'
import { AgentArrivalTimeoutError } from './errors'

const { applyPresence, reset } = useAgentStateStore.getState()
beforeEach(reset)

describe('agentArrival', () => {
  test('MoniBot already in the call is not waited for: no event would come', async () => {
    applyPresence(true)
    await agentArrival(0)
  })

  test('other news of the session does not count as his arrival', async () => {
    const arrival = agentArrival(20)
    useAgentStateStore.getState().applyEvent({ state: 'idle', at: 1 })
    applyPresence(false)
    await expect(arrival).rejects.toBeInstanceOf(AgentArrivalTimeoutError)
  })

  test('his arrival within the limit ends the wait', async () => {
    const arrival = agentArrival(1000)
    applyPresence(true)
    await arrival
  })
})

describe('the open call', () => {
  test('stays open when MoniBot leaves it, and closes for the next session', () => {
    applyPresence(true)
    applyPresence(false)
    expect(useAgentStateStore.getState()).toMatchObject({ agentPresent: false, agentArrived: true })
    reset()
    expect(useAgentStateStore.getState().agentArrived).toBe(false)
  })
})

describe('RecallLimit', () => {
  test('stops calling a MoniBot who keeps leaving', () => {
    const limit = new RecallLimit()
    const taken = [0, 5_000, 10_000, 15_000, 20_000].map((now) => limit.take(now))
    expect(taken).toEqual([true, true, true, false, false])
  })

  test('refused calls do not extend the wait, so a long call can recover', () => {
    const limit = new RecallLimit()
    for (const now of [0, 1, 2, 60_000, 120_000]) limit.take(now)
    expect(limit.take(5 * 60_000)).toBe(true)
  })
})

test('a delayed call response cannot undo a newer departure', () => {
  presenceOnCallSuccess()('already_in_call')
  expect(useAgentStateStore.getState().agentPresent).toBe(true)
  applyPresence(false)
  const complete = presenceOnCallSuccess()
  applyPresence(false)
  complete('already_in_call')
  expect(useAgentStateStore.getState()).toMatchObject({ agentPresent: false, agentArrived: true })
})

test('a newer absence keeps the call closed until a fresh retry succeeds', () => {
  const complete = presenceOnCallSuccess()
  applyPresence(false)
  complete('already_in_call')
  expect(useAgentStateStore.getState().agentArrived).toBe(false)
  presenceOnCallSuccess()('already_in_call')
  expect(useAgentStateStore.getState().agentArrived).toBe(true)
})
