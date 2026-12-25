import { idParamsSchema } from '@monibot/types'
import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import { isLastSessionEvent } from '../lib/session-event-hub'
import { validate } from '../lib/validate'
import { requireSession } from '../middlewares/auth.middleware'
import { watchSession } from '../services/session-events.service'
import { getSessionRow } from '../services/sessions.service'

/** Below Bun's `idleTimeout` (255 s) and typical proxy timeouts. */
const HEARTBEAT_MS = 15_000

export const sessionEventsRoutes = new Hono().get(
  '/:id/events',
  requireSession,
  validate('param', idParamsSchema),
  async (c) => {
    const { id } = c.req.valid('param')
    // Once the stream is open it is too late to answer 404.
    await getSessionRow(id)
    const response = streamSSE(c, async (stream) => {
      let finish = () => {}
      const finished = new Promise<void>((resolve) => {
        finish = resolve
      })
      stream.onAbort(() => finish())
      const heartbeat = setInterval(() => {
        void stream.writeSSE({ event: 'ping', data: '' })
      }, HEARTBEAT_MS)
      try {
        const stop = await watchSession(id, (event) => {
          const sent = stream.writeSSE({ event: event.type, data: JSON.stringify(event.data) })
          // Closing the stream before the write completes would lose the last event.
          if (isLastSessionEvent(event)) void sent.then(() => finish())
        })
        await finished
        stop()
      } finally {
        clearInterval(heartbeat)
      }
    })
    // The web reaches this stream through Next's rewrite proxy, whose gzip would hold events in
    // its buffer; `no-transform` keeps proxies from compressing (or nginx from buffering) it.
    // Set on the context: Hono re-applies context headers over the returned response's.
    c.header('Cache-Control', 'no-cache, no-transform')
    c.header('X-Accel-Buffering', 'no')
    return response
  }
)
