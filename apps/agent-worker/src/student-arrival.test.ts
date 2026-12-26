import { describe, expect, test } from 'bun:test'
import { awaitStudent } from './student-arrival'

const KEY_DELIVERY_MS = 100
const NO_STUDENT_MS = 250
const INAUDIBLE_MS = 350
const KEY_ROTATION_AGE_MS = 1_000

function setUp() {
  const seen: string[] = []
  const arrival = awaitStudent({
    onArrived: () => seen.push('arrived'),
    onAudible: () => seen.push('audible'),
    onNobodyCame: () => seen.push('nobody'),
    onStillInaudible: ({ studentPresence, ownKey }) =>
      seen.push(`inaudible presence=${studentPresence} key=${ownKey}`),
    noStudentTimeoutMs: NO_STUDENT_MS,
    keyDeliveryMs: KEY_DELIVERY_MS,
    keyRotationAgeMs: KEY_ROTATION_AGE_MS,
    inaudibleTimeoutMs: INAUDIBLE_MS,
  })
  return { seen, arrival }
}

const delivered = () => Bun.sleep(KEY_DELIVERY_MS + 40)
const timedOut = () => Bun.sleep(NO_STUDENT_MS + 40)

describe('awaitStudent', () => {
  test('greets only once the student can have our key, and only once', async () => {
    const { seen, arrival } = setUp()
    arrival.start()
    arrival.onPresence('page')
    arrival.onInRoom('page')
    expect(seen).toEqual(['arrived'])
    await delivered()
    expect(seen).toEqual(['arrived'])
    arrival.onOwnKey()
    expect(seen).toEqual(['arrived'])
    await delivered()
    expect(seen).toEqual(['arrived', 'audible'])
    arrival.onInRoom(undefined)
    arrival.onInRoom('page')
    arrival.onPresence('page')
    await timedOut()
    expect(seen).toEqual(['arrived', 'audible'])
  })

  test('waits for the student to be in LiveKit, however late', async () => {
    const { seen, arrival } = setUp()
    arrival.start()
    arrival.onPresence('page')
    arrival.onOwnKey()
    await timedOut()
    expect(seen).toEqual(['arrived'])
    arrival.onInRoom('page')
    expect(seen).toEqual(['arrived', 'audible'])
  })

  test('a restarted worker announces itself to a student only LiveKit shows', async () => {
    const { seen, arrival } = setUp()
    arrival.onInRoom('page')
    expect(seen).toEqual([])
    arrival.start()
    expect(seen).toEqual(['arrived'])
    arrival.onOwnKey()
    await delivered()
    // Our key went to nobody: the student's device is unknown until their presence comes again.
    expect(seen).toEqual(['arrived'])
    arrival.onPresence('page')
    await delivered()
    expect(seen).toEqual(['arrived', 'audible'])
  })

  test('a page reloaded before the greeting needs our key too', async () => {
    const { seen, arrival } = setUp()
    arrival.start()
    arrival.onOwnKey()
    arrival.onPresence('page')
    await delivered()
    arrival.onInRoom('reloaded')
    await delivered()
    expect(seen).toEqual(['arrived'])
    arrival.onPresence('reloaded')
    await delivered()
    expect(seen).toEqual(['arrived', 'audible'])
  })

  test('a student who finds an old key hears only from the new one on', async () => {
    const { seen, arrival } = setUp()
    arrival.start()
    arrival.onInRoom('page')
    arrival.onOwnKey()
    await Bun.sleep(KEY_ROTATION_AGE_MS)
    arrival.onPresence('page')
    await delivered()
    expect(seen).not.toContain('audible')
    arrival.onOwnKey()
    await delivered()
    expect(seen).toContain('audible')
  })

  test('a call left mute says what is missing, and recovers', async () => {
    const { seen, arrival } = setUp()
    arrival.start()
    arrival.onInRoom('page')
    arrival.onPresence('page')
    await Bun.sleep(INAUDIBLE_MS + 40)
    expect(seen).toEqual(['arrived', 'inaudible presence=true key=false'])
    arrival.onOwnKey()
    await delivered()
    expect(seen.at(-1)).toBe('audible')
  })

  test('an empty call ends, but never one that somebody entered', async () => {
    const empty = setUp()
    empty.arrival.start()
    const entered = setUp()
    entered.arrival.start()
    entered.arrival.onPresence('page')
    const stopped = setUp()
    stopped.arrival.start()
    stopped.arrival.stop()
    await timedOut()
    expect(empty.seen).toEqual(['nobody'])
    expect(entered.seen).toEqual(['arrived'])
    expect(stopped.seen).toEqual([])
  })
})
