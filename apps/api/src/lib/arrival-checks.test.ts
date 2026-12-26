import { expect, jest, test } from 'bun:test'
import { MAX_DISPATCH_ATTEMPTS, nextArrivalCheck } from './agent-dispatch'
import { ArrivalChecks } from './arrival-checks'

test('old grace timers cannot restart retries after three dropped dispatches', async () => {
  jest.useFakeTimers()
  try {
    const checks = new ArrivalChecks()
    const attempts: number[] = []
    const errors: unknown[] = []
    const dispatch = (attempt: number) => {
      attempts.push(attempt)
      const check = async () => {
        if (nextArrivalCheck({ attempt, agentInRoom: false, studentWaiting: true }) === 'retry') {
          dispatch(attempt + 1)
        }
      }
      checks.watch('room', 5000, 22000, check, check, (error) => errors.push(error))
    }
    dispatch(1)
    for (const delay of [5000, 5000, 5000, 22000]) {
      jest.advanceTimersByTime(delay)
      await checks.queue.run('room', async () => {})
    }
    expect(errors).toEqual([])
    expect(attempts).toHaveLength(MAX_DISPATCH_ATTEMPTS)
    expect(attempts).toEqual([1, 2, 3])
  } finally {
    jest.useRealTimers()
  }
})
