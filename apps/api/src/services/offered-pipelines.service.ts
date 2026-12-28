import type { PipelineVersion, SessionPipeline } from '@monibot/types'
import { HttpError } from '../lib/http-error'
import { availabilityOf, availabilityOfV2 } from '../lib/pipeline-catalog'
import { listManagedPipelines, readPipelineCatalog } from './managed-pipelines.service'
import { listInstalledModels } from './ollama.service'
import { OFFERED, versionOf } from './pipelines.service'

/** The configurations of the environment, the default one first. */
async function listInstallationPipelines(): Promise<PipelineVersion[]> {
  const installed = await listInstalledModels()
  const offered = OFFERED.map((pipeline) => ({
    pipeline,
    availability: availabilityOf(pipeline.config, installed),
  }))
    // An alternative that was never installed is not an outage worth showing.
    .filter(({ pipeline, availability }) => pipeline.isDefault || availability !== 'model_missing')
  return Promise.all(
    offered.map(async ({ pipeline: { isDefault, ...pipeline }, availability }) => {
      const { id, name, version } = await versionOf(pipeline)
      return { id, name, version, config: pipeline.config, services: {}, isDefault, availability }
    })
  )
}

/** The published version of each pipeline made in MoniBot, by name. */
async function listPublishedPipelines(): Promise<PipelineVersion[]> {
  const catalog = await readPipelineCatalog()
  const pipelines = await listManagedPipelines(catalog)
  return pipelines
    .flatMap(({ archived, published }) => (published && !archived ? [published] : []))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    .map(({ id, name, version, config }) => {
      const { stt, retrieval, llm, tts } = config
      const used = new Set(
        [stt, retrieval.embeddings, llm, tts].map((stage) => stage.connectionRevisionId)
      )
      return {
        id,
        name,
        version,
        config,
        services: Object.fromEntries(
          catalog.connections
            .filter(({ revisionId }) => used.has(revisionId))
            .map(({ revisionId, name, endpoint, location }) => [
              revisionId,
              { name, host: new URL(endpoint).host, location },
            ])
        ),
        isDefault: false,
        availability: availabilityOfV2(config, catalog),
      }
    })
}

/** What new sessions can choose from, the installation's own first. */
export async function listPipelines(): Promise<PipelineVersion[]> {
  return (await Promise.all([listInstallationPipelines(), listPublishedPipelines()])).flat()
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
