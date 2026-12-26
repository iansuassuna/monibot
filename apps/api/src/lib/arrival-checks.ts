import { KeyedQueue } from './keyed-queue'

/** Serialize encrypted-call checks with dispatches so even a queued timer sees a replacement. */
export class ArrivalChecks {
  readonly queue = new KeyedQueue()
  readonly #current = new Map<string, symbol>()

  watch(
    room: string,
    earlyMs: number,
    lateMs: number,
    early: () => Promise<void>,
    late: () => Promise<void>,
    failed: (error: unknown) => void
  ) {
    const token = Symbol()
    this.#current.set(room, token)
    const schedule = (delay: number, check: () => Promise<void>, last: boolean) =>
      setTimeout(() => {
        this.queue
          .run(room, async () => {
            if (this.#current.get(room) !== token) return
            if (last) this.#current.delete(room)
            await check()
          })
          .catch(failed)
      }, delay)
    schedule(earlyMs, early, false)
    schedule(lateMs, late, true)
  }
}
