import { idParamsSchema, studentArrivalSchema } from '@monibot/types'
import { Hono } from 'hono'
import { success } from '../lib/envelope'
import { validate } from '../lib/validate'
import { requireSession } from '../middlewares/auth.middleware'
import { requireAgentSecret } from '../middlewares/internal-auth.middleware'
import {
  callAgentAgain,
  enterCall,
  enterCallAsAgent,
  studentArrived,
} from '../services/call.service'

/** Mounted under `/sessions`, beside `sessionsRoutes`. */
export const callRoutes = new Hono()
  .post('/:id/call', requireSession, validate('param', idParamsSchema), async (c) => {
    const credentials = await enterCall(c.req.valid('param').id, {
      id: c.var.user.id,
      name: c.var.user.name,
    })
    // An access token and the call password: never cached by the browser or a proxy.
    c.header('Cache-Control', 'no-store')
    return c.json(success(credentials), 200)
  })
  .post('/:id/call/agent', requireSession, validate('param', idParamsSchema), async (c) =>
    c.json(success(await callAgentAgain(c.req.valid('param').id)), 200)
  )
  .post(
    '/:id/student-arrival',
    requireAgentSecret,
    validate('param', idParamsSchema),
    validate('json', studentArrivalSchema),
    async (c) =>
      c.json(success(await studentArrived(c.req.valid('param').id, c.req.valid('json'))), 200)
  )
  .post('/:id/agent-call', requireAgentSecret, validate('param', idParamsSchema), async (c) => {
    const credentials = await enterCallAsAgent(c.req.valid('param').id)
    c.header('Cache-Control', 'no-store')
    return c.json(success(credentials), 200)
  })
