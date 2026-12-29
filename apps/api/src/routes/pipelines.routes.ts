import {
  archivePipelineSchema,
  createManagedPipelineSchema,
  idParamsSchema,
  publishPipelineSchema,
  restorePipelineVersionSchema,
  savePipelineDraftSchema,
  setDefaultPipelineSchema,
} from '@monibot/types'
import { Hono } from 'hono'
import { success } from '../lib/envelope'
import { validate } from '../lib/validate'
import { requireResearcher } from '../middlewares/auth.middleware'
import {
  createManagedPipeline,
  getEditorCatalog,
  listManagedPipelines,
  listPipelineVersions,
  publishPipeline,
  restoreVersion,
  saveDraft,
  setArchived,
  setDefault,
} from '../services/managed-pipelines.service'
import { listPipelines } from '../services/offered-pipelines.service'
import { testPipeline } from '../services/pipeline-test.service'

export const pipelinesRoutes = new Hono()
  /** What a new session can be created with. The others manage the pipelines themselves. */
  .get('/', requireResearcher, async (c) => c.json(success(await listPipelines()), 200))
  .get('/catalog', requireResearcher, async (c) => c.json(success(await getEditorCatalog()), 200))
  .get('/managed', requireResearcher, async (c) =>
    c.json(success(await listManagedPipelines()), 200)
  )
  .post('/managed', requireResearcher, validate('json', createManagedPipelineSchema), async (c) =>
    c.json(success(await createManagedPipeline(c.req.valid('json'))), 201)
  )
  .put(
    '/managed/:id/draft',
    requireResearcher,
    validate('param', idParamsSchema),
    validate('json', savePipelineDraftSchema),
    async (c) => c.json(success(await saveDraft(c.req.valid('param').id, c.req.valid('json'))), 200)
  )
  .post(
    '/managed/:id/publish',
    requireResearcher,
    validate('param', idParamsSchema),
    validate('json', publishPipelineSchema),
    async (c) =>
      c.json(success(await publishPipeline(c.req.valid('param').id, c.req.valid('json'))), 200)
  )
  /** Reaches the services of the draft, which may charge for it. */
  .post(
    '/managed/:id/test',
    requireResearcher,
    validate('param', idParamsSchema),
    validate('json', publishPipelineSchema),
    async (c) =>
      c.json(success(await testPipeline(c.req.valid('param').id, c.req.valid('json'))), 200)
  )
  .get('/managed/:id/versions', requireResearcher, validate('param', idParamsSchema), async (c) =>
    c.json(success(await listPipelineVersions(c.req.valid('param').id)), 200)
  )
  .post(
    '/managed/:id/restore',
    requireResearcher,
    validate('param', idParamsSchema),
    validate('json', restorePipelineVersionSchema),
    async (c) =>
      c.json(success(await restoreVersion(c.req.valid('param').id, c.req.valid('json'))), 200)
  )
  .put(
    '/managed/:id/archived',
    requireResearcher,
    validate('param', idParamsSchema),
    validate('json', archivePipelineSchema),
    async (c) =>
      c.json(success(await setArchived(c.req.valid('param').id, c.req.valid('json').archived)), 200)
  )
  .put(
    '/managed/:id/default',
    requireResearcher,
    validate('param', idParamsSchema),
    validate('json', setDefaultPipelineSchema),
    async (c) =>
      c.json(success(await setDefault(c.req.valid('param').id, c.req.valid('json').isDefault)), 200)
  )
