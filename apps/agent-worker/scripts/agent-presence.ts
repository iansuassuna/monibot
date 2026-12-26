/** Whether MoniBot is in the call now, by the session's events, and a way to wait for him. */
export class AgentPresence {
  #present = false
  readonly #waiters = new Set<() => void>()

  /** Waits in progress. */
  get waiting(): number {
    return this.#waiters.size
  }

  /** Takes the presence of a snapshot or of an `agent-presence` event: the last one counts. */
  update(present: boolean): void {
    this.#present = present
    if (present) for (const arrived of [...this.#waiters]) arrived()
  }

  /** Resolves once he is there, at once if he already is; rejects when the time is over. */
  arrival(limitMs: number): Promise<void> {
    if (this.#present) return Promise.resolve()
    return new Promise((resolve, reject) => {
      const arrived = () => {
        clearTimeout(timer)
        this.#waiters.delete(arrived)
        resolve()
      }
      const timer = setTimeout(() => {
        this.#waiters.delete(arrived)
        reject(new Error('MoniBot did not come before the student'))
      }, limitMs)
      this.#waiters.add(arrived)
    })
  }
}
