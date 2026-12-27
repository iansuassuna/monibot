import { Hono } from 'hono'
import { success } from '../lib/envelope'
import { requireResearcher } from '../middlewares/auth.middleware'
import { listPipelines } from '../services/pipelines.service'

export const pipelinesRoutes = new Hono().get('/', requireResearcher, async (c) =>
  c.json(success(await listPipelines()), 200)
)
