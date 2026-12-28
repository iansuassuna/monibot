import { type DbExecutor, getDb, type PipelineVersionRow, pipelineVersions } from '@monibot/db'
import type { PipelineVersion, SessionPipeline, StoredPipelineConfig } from '@monibot/types'
import { and, eq, max, sql } from 'drizzle-orm'
import { env, hostedLlm } from '../env'
import { HttpError } from '../lib/http-error'
import { availabilityOf, offeredPipelines, pipelineFingerprint } from '../lib/pipeline-catalog'
import { listInstalledModels } from './ollama.service'

export const OFFERED = offeredPipelines({
  speech: env,
  embeddingModel: env.OLLAMA_EMBED_MODEL,
  localLlmModel: env.OLLAMA_LLM_MODEL,
  hosted: hostedLlm,
})

/** The recorded version of a configuration, added as the pipeline's next one if it is new. */
export async function versionOf(
  pipeline: { key: string; name: string; config: StoredPipelineConfig },
  executor: DbExecutor = getDb()
): Promise<PipelineVersionRow> {
  const { key, name, config } = pipeline
  const fingerprint = pipelineFingerprint(pipeline)
  const recorded = and(
    eq(pipelineVersions.pipelineKey, key),
    eq(pipelineVersions.fingerprint, fingerprint)
  )
  const [existing] = await executor.select().from(pipelineVersions).where(recorded)
  if (existing) return existing

  return executor.transaction(async (tx) => {
    // Two first requests at once would otherwise both number the same next version.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`pipeline:${key}`}))`)
    const [added] = await tx.select().from(pipelineVersions).where(recorded)
    if (added) return added
    const [last] = await tx
      .select({ version: max(pipelineVersions.version) })
      .from(pipelineVersions)
      .where(eq(pipelineVersions.pipelineKey, key))
    const [row] = await tx
      .insert(pipelineVersions)
      .values({ pipelineKey: key, name, config, fingerprint, version: (last?.version ?? 0) + 1 })
      .returning()
    if (!row) throw new Error('Insert into pipeline_versions returned no row')
    return row
  })
}

/** What new sessions can choose from: the current version of each pipeline, the default first. */
export async function listPipelines(): Promise<PipelineVersion[]> {
  const installed = await listInstalledModels()
  const offered = OFFERED.map((pipeline) => ({
    pipeline,
    availability: availabilityOf(pipeline.config, installed),
  }))
    // An alternative that was never installed is not an outage worth showing.
    .filter(({ pipeline, availability }) => pipeline.isDefault || availability !== 'model_missing')
  return Promise.all(
    offered.map(async ({ pipeline, availability }) => {
      const { id, name, version } = await versionOf(pipeline)
      return {
        id,
        name,
        version,
        config: pipeline.config,
        isDefault: pipeline.isDefault,
        availability,
      }
    })
  )
}

/** The version as a session keeps it, or a 409 when a session could not run with it now. */
export async function resolvePipeline(versionId: string): Promise<SessionPipeline> {
  const pipeline = (await listPipelines()).find(({ id }) => id === versionId)
  if (!pipeline) {
    throw new HttpError(409, 'PIPELINE_UNAVAILABLE', 'This pipeline version is no longer offered', {
      reason: 'not_offered',
    })
  }
  const { name, version, config, availability } = pipeline
  if (availability !== 'available') {
    throw new HttpError(409, 'PIPELINE_UNAVAILABLE', 'This pipeline version cannot run now', {
      reason: availability,
    })
  }
  return { versionId, name, version, config }
}
