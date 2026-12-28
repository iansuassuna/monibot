import {
  agentPresenceSchema,
  agentSpeechEventSchema,
  agentStateEventSchema,
  createTutoringSessionSchema,
  idParamsSchema,
  listTutoringSessionsQuerySchema,
  reportedInferenceSchema,
  sessionConnectionsRequestSchema,
  studentSpeechEventSchema,
} from '@monibot/types'
import { Hono } from 'hono'
import { success } from '../lib/envelope'
import { validate } from '../lib/validate'
import { requireResearcher, requireSession } from '../middlewares/auth.middleware'
import { requireAgentSecret } from '../middlewares/internal-auth.middleware'
import {
  publishAgentEvent,
  publishAgentSpeech,
  publishStudentSpeech,
} from '../services/agent-events.service'
import { createSession, endSession } from '../services/call.service'
import { openSessionConnections } from '../services/connections.service'
import { reportAgentPresence } from '../services/session-events.service'
import { listParticipants } from '../services/session-participants.service'
import {
  getSessionForAgent,
  getSessionRow,
  getStudentSession,
  listOpenSessions,
  listSessions,
  listTurnCounts,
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
  .get('/turn-counts', requireResearcher, async (c) => c.json(success(await listTurnCounts()), 200))
  .get('/:id', requireAgentSecret, validate('param', idParamsSchema), async (c) =>
    c.json(success(await getSessionForAgent(c.req.valid('param').id)), 200)
  )
  .get('/:id/summary', requireSession, validate('param', idParamsSchema), async (c) =>
    c.json(success(await getStudentSession(c.req.valid('param').id)), 200)
  )
  .post(
    '/:id/connections',
    requireAgentSecret,
    validate('param', idParamsSchema),
    validate('json', sessionConnectionsRequestSchema),
    async (c) => {
      const session = await getSessionRow(c.req.valid('param').id)
      const opened = await openSessionConnections(session, c.req.valid('json').grant)
      c.header('Cache-Control', 'no-store')
      return c.json(success(opened), 200)
    }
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
  .post(
    '/:id/agent-speech',
    requireAgentSecret,
    validate('param', idParamsSchema),
    validate('json', agentSpeechEventSchema),
    (c) => c.json(success(publishAgentSpeech(c.req.valid('param').id, c.req.valid('json'))), 202)
  )
  .post(
    '/:id/student-speech',
    requireAgentSecret,
    validate('param', idParamsSchema),
    validate('json', studentSpeechEventSchema),
    (c) => c.json(success(publishStudentSpeech(c.req.valid('param').id, c.req.valid('json'))), 202)
  )
  .post(
    '/:id/inference-config',
    requireAgentSecret,
    validate('param', idParamsSchema),
    validate('json', reportedInferenceSchema),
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
    (c) =>
      c.json(success(reportAgentPresence(c.req.valid('param').id, c.req.valid('json').state)), 200)
  )
