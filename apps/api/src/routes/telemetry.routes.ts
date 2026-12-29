import {
  analyticsQuerySchema,
  discardedTurnCreateSchema,
  interactionLogCreateSchema,
} from '@monibot/types'
import { Hono } from 'hono'
import { success } from '../lib/envelope'
import { validate } from '../lib/validate'
import { requireResearcher } from '../middlewares/auth.middleware'
import { requireAgentSecret } from '../middlewares/internal-auth.middleware'
import { getAnalytics, listMeasuredPipelines } from '../services/analytics.service'
import { recordDiscardedTurn, recordInteraction } from '../services/telemetry.service'

export const telemetryRoutes = new Hono()
  .post('/logs', requireAgentSecret, validate('json', interactionLogCreateSchema), async (c) =>
    c.json(success(await recordInteraction(c.req.valid('json'))), 201)
  )
  .post(
    '/discarded-turns',
    requireAgentSecret,
    validate('json', discardedTurnCreateSchema),
    async (c) => c.json(success(await recordDiscardedTurn(c.req.valid('json'))), 201)
  )
  .get('/analytics', requireResearcher, validate('query', analyticsQuerySchema), async (c) =>
    c.json(success(await getAnalytics(c.req.valid('query'))), 200)
  )
  .get('/analytics/pipelines', requireResearcher, async (c) =>
    c.json(success(await listMeasuredPipelines()), 200)
  )
