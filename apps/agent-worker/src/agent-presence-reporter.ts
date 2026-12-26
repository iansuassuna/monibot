import { createLogger } from '@monibot/logger'
import { AGENT_PRESENCE_HEARTBEAT_MS, type AgentPresenceState } from '@monibot/types'
import { reportAgentPresence } from './api-client'

const logger = createLogger('AgentPresence')

/**
 * Tells the API, and so the pages, that MoniBot is in the call: `joined` now, a heartbeat while
 * connected, `left` on stop. Failures are logged and never thrown: the call must keep working even
 * when the API is unreachable.
 *
 * @returns stop function, to run at job shutdown.
 */
export function startAgentPresence(sessionId: string): () => Promise<void> {
  const report = async (state: AgentPresenceState) => {
    try {
      await reportAgentPresence(sessionId, state)
      if (state !== 'heartbeat') logger.info('Presence reported', { sessionId, state })
    } catch (error) {
      logger.warn('Presence report failed', { sessionId, state, error })
    }
  }
  void report('joined')
  const heartbeat = setInterval(() => void report('heartbeat'), AGENT_PRESENCE_HEARTBEAT_MS)
  return async () => {
    clearInterval(heartbeat)
    await report('left')
  }
}
