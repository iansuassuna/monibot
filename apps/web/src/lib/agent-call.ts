import { AgentArrivalTimeoutError } from '@/lib/errors'
import { useAgentStateStore } from '@/stores/agent-state-store'

/** How long a page waits for MoniBot before saying that he did not come. */
export const AGENT_ARRIVAL_LIMIT_MS = 20_000

/** Resolves once the session's events say that MoniBot is in the call, at once if he already is. */
export function agentArrival(limitMs = AGENT_ARRIVAL_LIMIT_MS): Promise<void> {
  if (useAgentStateStore.getState().agentPresent) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe()
      reject(new AgentArrivalTimeoutError())
    }, limitMs)
    const unsubscribe = useAgentStateStore.subscribe(({ agentPresent }) => {
      if (!agentPresent) return
      clearTimeout(timer)
      unsubscribe()
      resolve()
    })
  })
}

const MAX_RECALLS = 3
const RECALL_WINDOW_MS = 5 * 60_000

/**
 * Bounds how often the page calls MoniBot back by itself. One who arrives and leaves at once would
 * otherwise be called forever, since every call of his succeeds.
 */
export class RecallLimit {
  #recalls: number[] = []

  /** Whether one more call may be made at `now`; if so, it counts. */
  take(now: number): boolean {
    this.#recalls = this.#recalls.filter((at) => now - at < RECALL_WINDOW_MS)
    if (this.#recalls.length >= MAX_RECALLS) return false
    this.#recalls.push(now)
    return true
  }
}

/** A departure during the request takes precedence even if presence was already false. */
export function presenceOnCallSuccess() {
  const revision = useAgentStateStore.getState().presenceRevision
  return (outcome: string) => {
    const current = useAgentStateStore.getState()
    if (outcome === 'already_in_call' && current.presenceRevision === revision) {
      current.applyPresence(true)
    }
  }
}
