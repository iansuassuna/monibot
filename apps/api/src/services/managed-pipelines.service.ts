import {
  type DbExecutor,
  getDb,
  type PipelineRow,
  type PipelineVersionRow,
  pipelines,
  pipelineVersions,
} from '@monibot/db'
import { createLogger } from '@monibot/logger'
import {
  type CreateManagedPipeline,
  type ManagedPipeline,
  PIPELINE_ADAPTERS,
  type PipelineCatalog,
  type PipelineEditorCatalog,
  type PublishedVersion,
  type PublishPipeline,
  pipelineConfigV2Schema,
  type RestorePipelineVersion,
  type SavePipelineDraft,
  validatePipelineConfig,
} from '@monibot/types'
import { and, desc, eq, sql } from 'drizzle-orm'
import { env } from '../env'
import { HttpError, notFound } from '../lib/http-error'
import { pipelineFingerprint, toConfigV2 } from '../lib/pipeline-catalog'
import { currentRevisions, ENVIRONMENT, listConnectionRevisions } from './connections.service'
import { OFFERED, versionOf } from './pipelines.service'

const logger = createLogger('ManagedPipelinesService')

/** What configurations are checked against, with the services as they answer now. */
export async function readPipelineCatalog(): Promise<PipelineCatalog> {
  const connections = await listConnectionRevisions()
  return {
    adapters: PIPELINE_ADAPTERS,
    connections,
    models: connections.flatMap(({ models }) => models),
    indexedEmbeddingModel: env.OLLAMA_EMBED_MODEL,
  }
}

export async function getEditorCatalog(): Promise<PipelineEditorCatalog> {
  const [connections, templates] = await Promise.all([
    listConnectionRevisions(),
    Promise.all(
      OFFERED.map(async (pipeline) => ({
        versionId: (await versionOf(pipeline)).id,
        name: pipeline.name,
        config: toConfigV2(pipeline.config, ENVIRONMENT),
      }))
    ),
  ])
  return {
    connections,
    currentRevisionIds: currentRevisions(connections).map(({ revisionId }) => revisionId),
    indexedEmbeddingModel: env.OLLAMA_EMBED_MODEL,
    templates,
  }
}

const toPublished = (row: PipelineVersionRow): PublishedVersion => ({
  id: row.id,
  version: row.version,
  name: row.name,
  config: pipelineConfigV2Schema.parse(row.config),
  createdAt: row.createdAt.toISOString(),
})

function describe(
  row: PipelineRow,
  version: PipelineVersionRow | null,
  catalog: PipelineCatalog
): ManagedPipeline {
  const published = version && toPublished(version)
  return {
    id: row.id,
    name: row.name,
    draft: row.draft,
    draftRevision: row.draftRevision,
    draftIssues: validatePipelineConfig(row.draft, catalog),
    published: published && {
      ...published,
      issues: validatePipelineConfig(published.config, catalog),
    },
    hasUnpublishedChanges:
      pipelineFingerprint({ name: row.name, config: row.draft }) !== version?.fingerprint,
    isDefault: row.isDefault,
    archived: row.archivedAt !== null,
    updatedAt: row.updatedAt.toISOString(),
  }
}

const selectPipelines = (executor: DbExecutor = getDb()) =>
  executor
    .select({ row: pipelines, version: pipelineVersions })
    .from(pipelines)
    .leftJoin(pipelineVersions, eq(pipelines.publishedVersionId, pipelineVersions.id))

export async function listManagedPipelines(known?: PipelineCatalog): Promise<ManagedPipeline[]> {
  const [rows, catalog] = await Promise.all([
    selectPipelines().orderBy(desc(pipelines.updatedAt)),
    known ?? readPipelineCatalog(),
  ])
  return rows.map(({ row, version }) => describe(row, version, catalog))
}

export async function getManagedPipeline(id: string): Promise<ManagedPipeline> {
  const [[found], catalog] = await Promise.all([
    selectPipelines().where(eq(pipelines.id, id)),
    readPipelineCatalog(),
  ])
  if (!found) throw notFound('Pipeline')
  return describe(found.row, found.version, catalog)
}

/** Also how a pipeline is duplicated: the copy starts from the configuration it is given. */
export async function createManagedPipeline({
  name,
  config,
}: CreateManagedPipeline): Promise<ManagedPipeline> {
  const [row] = await getDb()
    .insert(pipelines)
    .values({ name, draft: config })
    .returning({ id: pipelines.id })
  if (!row) throw new Error('Insert into pipelines returned no row')
  logger.info('Pipeline created', { pipelineId: row.id })
  return getManagedPipeline(row.id)
}

/** The pipeline, which nobody else can change until the transaction ends. */
async function lockDraft(tx: DbExecutor, id: string, draftRevision: number): Promise<PipelineRow> {
  const [row] = await tx.select().from(pipelines).where(eq(pipelines.id, id)).for('update')
  if (!row) throw notFound('Pipeline')
  if (row.archivedAt) throw new HttpError(409, 'CONFLICT', 'The pipeline is archived')
  if (row.draftRevision !== draftRevision) {
    throw new HttpError(409, 'CONFLICT', 'The draft was changed by someone else')
  }
  return row
}

/** A draft may be saved with problems, which only stop it from being published. */
export async function saveDraft(
  id: string,
  { name, config, draftRevision }: SavePipelineDraft
): Promise<ManagedPipeline> {
  await getDb().transaction(async (tx) => {
    await lockDraft(tx, id, draftRevision)
    await tx
      .update(pipelines)
      .set({ name, draft: config, draftRevision: draftRevision + 1, updatedAt: new Date() })
      .where(eq(pipelines.id, id))
  })
  return getManagedPipeline(id)
}

/** Records the draft as a version and offers it to new sessions. Sessions that exist keep theirs. */
export async function publishPipeline(
  id: string,
  { draftRevision }: PublishPipeline
): Promise<ManagedPipeline> {
  // Read before the lock: it asks services that may take seconds to answer.
  const catalog = await readPipelineCatalog()
  await getDb().transaction(async (tx) => {
    const { name, draft } = await lockDraft(tx, id, draftRevision)
    const issues = validatePipelineConfig(draft, catalog)
    if (issues.some(({ severity }) => severity === 'error')) {
      throw new HttpError(422, 'VALIDATION_ERROR', 'The draft has problems', { issues })
    }
    const version = await versionOf({ key: id, name, config: draft }, tx)
    await tx
      .update(pipelines)
      .set({ publishedVersionId: version.id, updatedAt: new Date() })
      .where(eq(pipelines.id, id))
    logger.info('Pipeline published', { pipelineId: id, version: version.version })
  })
  return getManagedPipeline(id)
}

/** Every version of a pipeline, the newest first. */
export async function listPipelineVersions(id: string): Promise<PublishedVersion[]> {
  const [pipeline] = await getDb()
    .select({ id: pipelines.id })
    .from(pipelines)
    .where(eq(pipelines.id, id))
  if (!pipeline) throw notFound('Pipeline')
  const rows = await getDb()
    .select()
    .from(pipelineVersions)
    .where(eq(pipelineVersions.pipelineKey, id))
    .orderBy(desc(pipelineVersions.version))
  return rows.map(toPublished)
}

/** Puts an old version in the draft. New sessions change only when it is published. */
export async function restoreVersion(
  id: string,
  { versionId, draftRevision }: RestorePipelineVersion
): Promise<ManagedPipeline> {
  await getDb().transaction(async (tx) => {
    await lockDraft(tx, id, draftRevision)
    const [version] = await tx
      .select()
      .from(pipelineVersions)
      .where(and(eq(pipelineVersions.id, versionId), eq(pipelineVersions.pipelineKey, id)))
    if (!version) throw notFound('Pipeline version')
    const { name, config } = toPublished(version)
    await tx
      .update(pipelines)
      .set({ name, draft: config, draftRevision: draftRevision + 1, updatedAt: new Date() })
      .where(eq(pipelines.id, id))
  })
  return getManagedPipeline(id)
}

/** An archived pipeline is offered to no new session and keeps everything it has. */
export async function setArchived(id: string, archived: boolean): Promise<ManagedPipeline> {
  await getDb().transaction(async (tx) => {
    const [row] = await tx.select().from(pipelines).where(eq(pipelines.id, id)).for('update')
    if (!row) throw notFound('Pipeline')
    // Another default would take its place in new sessions without anyone having chosen it.
    if (archived && row.isDefault) {
      throw new HttpError(409, 'CONFLICT', 'The default pipeline cannot be archived')
    }
    await tx
      .update(pipelines)
      .set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() })
      .where(eq(pipelines.id, id))
  })
  logger.info('Pipeline archived or brought back', { pipelineId: id, archived })
  return getManagedPipeline(id)
}

/** Makes a published pipeline the default instead of the current one, or leaves none chosen. */
export async function setDefault(id: string, isDefault: boolean): Promise<ManagedPipeline> {
  await getDb().transaction(async (tx) => {
    // Two choices at once would otherwise each leave a default, which the index refuses.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('pipelines:default'))`)
    const [row] = await tx.select().from(pipelines).where(eq(pipelines.id, id)).for('update')
    if (!row) throw notFound('Pipeline')
    if (isDefault && (row.archivedAt || !row.publishedVersionId)) {
      throw new HttpError(409, 'CONFLICT', 'Only a published pipeline can be the default')
    }
    if (row.isDefault === isDefault) return
    if (isDefault) {
      await tx.update(pipelines).set({ isDefault: false }).where(eq(pipelines.isDefault, true))
    }
    await tx.update(pipelines).set({ isDefault }).where(eq(pipelines.id, id))
  })
  logger.info('Default pipeline set', { pipelineId: id, isDefault })
  return getManagedPipeline(id)
}
