import {
  connectionParamsSchema,
  createConnectionRevisionSchema,
  createConnectionSchema,
  idParamsSchema,
  modelProvidersQuerySchema,
  setConnectionCredentialSchema,
  updateConnectionSchema,
} from '@monibot/types'
import { Hono } from 'hono'
import { success } from '../lib/envelope'
import { validate } from '../lib/validate'
import { requireResearcher } from '../middlewares/auth.middleware'
import {
  createConnection,
  listConnections,
  listModelProviders,
  reviseConnection,
  setCredential,
  testConnection,
  updateConnection,
} from '../services/connections.service'

/** Credentials only come in: no answer here has one, not even in part. */
export const connectionsRoutes = new Hono()
  .get('/', requireResearcher, async (c) => c.json(success(await listConnections()), 200))
  .post('/', requireResearcher, validate('json', createConnectionSchema), async (c) =>
    c.json(success(await createConnection(c.req.valid('json'))), 201)
  )
  .put(
    '/:id',
    requireResearcher,
    validate('param', idParamsSchema),
    validate('json', updateConnectionSchema),
    async (c) =>
      c.json(success(await updateConnection(c.req.valid('param').id, c.req.valid('json'))), 200)
  )
  .post(
    '/:id/revisions',
    requireResearcher,
    validate('param', idParamsSchema),
    validate('json', createConnectionRevisionSchema),
    async (c) =>
      c.json(success(await reviseConnection(c.req.valid('param').id, c.req.valid('json'))), 201)
  )
  .put(
    '/:id/credential',
    requireResearcher,
    validate('param', idParamsSchema),
    validate('json', setConnectionCredentialSchema),
    async (c) =>
      c.json(success(await setCredential(c.req.valid('param').id, c.req.valid('json'))), 200)
  )
  .post('/:id/test', requireResearcher, validate('param', connectionParamsSchema), async (c) =>
    c.json(success(await testConnection(c.req.valid('param').id)), 200)
  )
  /** By revision, which is what a pipeline names. */
  .get(
    '/revisions/:id/providers',
    requireResearcher,
    validate('param', connectionParamsSchema),
    validate('query', modelProvidersQuerySchema),
    async (c) =>
      c.json(
        success(await listModelProviders(c.req.valid('param').id, c.req.valid('query').model)),
        200
      )
  )
