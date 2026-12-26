import { Hono } from 'hono'
import { requireMatrixWebhookSecret } from '../middlewares/internal-auth.middleware'

/**
 * Matrix Application Service endpoints (the homeserver appends `/_matrix/app/v1/...` to the
 * registration URL). Nothing in the events is used: in an encrypted room the API cannot read who
 * joins, and the worker reports it. They are still accepted, or the homeserver would resend them
 * forever. Responses follow the Matrix spec (`{}`), not the API envelope.
 */
export const matrixRoutes = new Hono()
  .put('/_matrix/app/v1/transactions/:txnId', requireMatrixWebhookSecret, (c) => c.json({}, 200))
  .post('/_matrix/app/v1/ping', requireMatrixWebhookSecret, (c) => c.json({}, 200))
