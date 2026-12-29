import { type DbExecutor, getDb, type PipelineVersionRow, pipelineVersions } from '@monibot/db'
import type { StoredPipelineConfig } from '@monibot/types'
import { and, eq, max, sql } from 'drizzle-orm'
import { env, hostedLlm } from '../env'
import { offeredPipelines, pipelineFingerprint } from '../lib/pipeline-catalog'

export const OFFERED = offeredPipelines({
  speech: env,
  embeddingModel: env.OLLAMA_EMBED_MODEL,
  localLlmModel: env.OLLAMA_LLM_MODEL,
  hasLocalLlm: env.LOCAL_LLM === 'on',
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
