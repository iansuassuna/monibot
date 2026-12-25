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
import { success } from '../lib/envelope'
import { validate } from '../lib/validate'
import { requireResearcher, requireSession } from '../middlewares/auth.middleware'
import {
  requireAgentSecret,
  requireMatrixWebhookSecret,
} from '../middlewares/internal-auth.middleware'
import { publishAgentEvent } from '../services/agent-events.service'
import { createSession, endSession } from '../services/call.service'
import { handleCallMemberEvent } from '../services/matrix.service'
import { reportAgentPresence } from '../services/session-events.service'
import { listParticipants } from '../services/session-participants.service'
import {
  getAgentE2eeKey,
  getSession,
  getStudentSession,
  listOpenSessions,
  listSessions,
  recordInferenceConfig,
} from '../services/sessions.service'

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
