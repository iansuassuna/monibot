/** Runs tasks of the same key one at a time, in order; other keys are not held up. */
export class KeyedQueue {
  readonly #last = new Map<string, Promise<unknown>>()

  /** Keys with a task running or waiting. */
  get size(): number {
    return this.#last.size
  }

  /** `task`'s own result. A task that fails does not stop the ones after it. */
  run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.#last.get(key) ?? Promise.resolve()
    const current = previous.then(task, task)
    this.#last.set(key, current)
    const forget = () => {
      if (this.#last.get(key) === current) this.#last.delete(key)
    }
    current.then(forget, forget)
    return current
  }
}
