import {
  agentPresenceSchema,
  agentStateEventSchema,
  createTutoringSessionSchema,
  idParamsSchema,
  listTutoringSessionsQuerySchema,
  matrixCallMemberEventSchema,
  workerInferenceConfigSchema,
} from '@monibot/types'
import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import { success } from '../lib/envelope'
import { validate } from '../lib/validate'
import { requireResearcher, requireSession } from '../middlewares/auth.middleware'
import {
  requireAgentSecret,
  requireMatrixWebhookSecret,
} from '../middlewares/internal-auth.middleware'
import { publishAgentEvent, subscribeAgentEvents } from '../services/agent-events.service'
import { handleCallMemberEvent } from '../services/matrix.service'
import { issueCallCredentials } from '../services/matrix-students.service'
import { reportAgentPresence } from '../services/session-events.service'
import { listParticipants } from '../services/session-participants.service'
import {
  createSession,
  endSession,
  getAgentE2eeKey,
  getSession,
  getSessionRow,
  getStudentSession,
  listOpenSessions,
  listSessions,
  recordInferenceConfig,
} from '../services/sessions.service'

/** Below Bun's `idleTimeout` (255 s) and typical proxy timeouts. */
const AGENT_EVENTS_HEARTBEAT_MS = 15_000

export const sessionsRoutes = new Hono()
  .post('/', requireResearcher, validate('json', createTutoringSessionSchema), async (c) =>
    c.json(success(await createSession(c.req.valid('json'))), 201)
  )
  .get('/', requireResearcher, validate('query', listTutoringSessionsQuerySchema), async (c) =>
    c.json(success(await listSessions(c.req.valid('query'))), 200)
  )
  .get('/open', requireSession, async (c) => c.json(success(await listOpenSessions()), 200))
  .get('/participants', requireResearcher, async (c) =>
    c.json(success(await listParticipants()), 200)
  )
  .post(
    '/matrix-webhook',
    requireMatrixWebhookSecret,
    validate('json', matrixCallMemberEventSchema),
    async (c) => c.json(success(await handleCallMemberEvent(c.req.valid('json'))), 200)
  )
  .get('/:id', requireAgentSecret, validate('param', idParamsSchema), async (c) =>
    c.json(success(await getSession(c.req.valid('param').id)), 200)
  )
  .get('/:id/summary', requireSession, validate('param', idParamsSchema), async (c) =>
    c.json(success(await getStudentSession(c.req.valid('param').id)), 200)
  )
  .post('/:id/matrix-credentials', requireSession, validate('param', idParamsSchema), async (c) => {
    const credentials = await issueCallCredentials(c.req.valid('param').id, {
      id: c.var.user.id,
      name: c.var.user.name,
    })
    // An access token and the call password: never cached by the browser or a proxy.
    c.header('Cache-Control', 'no-store')
    return c.json(success(credentials), 200)
  })
  .post('/:id/end', requireResearcher, validate('param', idParamsSchema), async (c) =>
    c.json(success(await endSession(c.req.valid('param').id)), 200)
  )
  .post(
    '/:id/agent-events',
    requireAgentSecret,
    validate('param', idParamsSchema),
    validate('json', agentStateEventSchema),
    (c) => c.json(success(publishAgentEvent(c.req.valid('param').id, c.req.valid('json'))), 202)
  )
  .get('/:id/agent-events', requireSession, validate('param', idParamsSchema), async (c) => {
    const { id } = c.req.valid('param')
    await getSessionRow(id)
    const response = streamSSE(c, async (stream) => {
      // Bun sends the response headers with the first chunk; without this the client would only
      // see the stream open at the first heartbeat.
      await stream.writeSSE({ event: 'ready', data: '' })
      const unsubscribe = subscribeAgentEvents(id, (event) => {
        void stream.writeSSE({ event: 'agent-state', data: JSON.stringify(event) })
      })
      // Proxies and Bun's idle timeout close a silent stream; a comment-like ping keeps it open.
      const heartbeat = setInterval(() => {
        void stream.writeSSE({ event: 'ping', data: '' })
      }, AGENT_EVENTS_HEARTBEAT_MS)
      await new Promise<void>((resolve) => stream.onAbort(resolve))
      clearInterval(heartbeat)
      unsubscribe()
    })
    // The web reaches this stream through Next's rewrite proxy, whose gzip would hold events in
    // its buffer; `no-transform` keeps proxies from compressing (or nginx from buffering) it.
    // Set on the context: Hono re-applies context headers over the returned response's.
    c.header('Cache-Control', 'no-cache, no-transform')
    c.header('X-Accel-Buffering', 'no')
    return response
  })
  .get('/:id/e2ee-key', requireAgentSecret, validate('param', idParamsSchema), async (c) =>
    c.json(success(await getAgentE2eeKey(c.req.valid('param').id)), 200)
  )
  .post(
    '/:id/inference-config',
    requireAgentSecret,
    validate('param', idParamsSchema),
    validate('json', workerInferenceConfigSchema),
    async (c) =>
      c.json(
        success(await recordInferenceConfig(c.req.valid('param').id, c.req.valid('json'))),
        200
      )
  )
  .post(
    '/:id/agent-presence',
    requireAgentSecret,
    validate('param', idParamsSchema),
    validate('json', agentPresenceSchema),
    async (c) =>
      c.json(
        success(await reportAgentPresence(c.req.valid('param').id, c.req.valid('json').state)),
        200
      )
  )
