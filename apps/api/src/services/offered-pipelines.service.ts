import type { PipelineConfigV2, PipelineVersion, SessionPipeline } from '@monibot/types'
import { HttpError } from '../lib/http-error'
import { availabilityOf, availabilityOfV2, toConfigV2 } from '../lib/pipeline-catalog'
import { ENVIRONMENT } from './connections.service'
import { listManagedPipelines, readPipelineCatalog } from './managed-pipelines.service'
import { listInstalledModels } from './ollama.service'
import { OFFERED, versionOf } from './pipelines.service'

/** The configurations of the environment, the default one first. */
async function listInstallationPipelines(): Promise<PipelineVersion[]> {
  const installed = await listInstalledModels()
  return Promise.all(
    OFFERED.map(async ({ isDefault, ...pipeline }) => {
      const { id, name, version } = await versionOf(pipeline)
      const { config } = pipeline
      const availability = availabilityOf(config, installed)
      return { id, name, version, config, services: {}, isDefault, availability }
    })
  )
}

/** The published version of each pipeline made in MoniBot, by name. */
async function listPublishedPipelines(): Promise<PipelineVersion[]> {
  const catalog = await readPipelineCatalog()
  const pipelines = await listManagedPipelines(catalog)
  return pipelines
    .flatMap(({ archived, isDefault, published }) =>
      published && !archived ? [{ ...published, isDefault }] : []
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    .map(({ id, name, version, config, isDefault }) => {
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
            .map(({ revisionId, name, endpoint, location, voices }) => {
              const inUse = voices?.find((voice) => voice.id === tts.voice)
              return [
                revisionId,
                {
                  name,
                  host: new URL(endpoint).host,
                  location,
                  ...(inUse ? { voiceNames: { [inUse.id]: inUse.name } } : {}),
                },
              ]
            })
        ),
        isDefault,
        availability: availabilityOfV2(config, catalog),
      }
    })
}

/** What new sessions can choose from: the default, the installation's own, then the others. */
export async function listPipelines(): Promise<PipelineVersion[]> {
  const [installation, published] = await Promise.all([
    listInstallationPipelines(),
    listPublishedPipelines(),
  ])
  // Also when it cannot run now: nothing takes the place of what a researcher chose.
  const chosen = published.find(({ isDefault }) => isDefault)
  const own = chosen ? installation.map((entry) => ({ ...entry, isDefault: false })) : installation
  return [
    ...(chosen ? [chosen] : []),
    // An alternative that was never installed is not an outage worth showing.
    ...own.filter(({ isDefault, availability }) => isDefault || availability !== 'model_missing'),
    ...published.filter((entry) => entry !== chosen),
  ]
}

/** What answers outside a session: the LLM of the default pipeline, or a 409 without a usable one. */
export async function defaultLlm(): Promise<PipelineConfigV2['llm']> {
  const pipeline = (await listPipelines()).find(({ isDefault }) => isDefault)
  if (!pipeline || pipeline.availability === 'needs_attention') {
    throw new HttpError(409, 'PIPELINE_UNAVAILABLE', 'There is no default pipeline that can run', {
      reason: pipeline?.availability ?? 'not_offered',
    })
  }
  const { config } = pipeline
  return (config.schemaVersion === 2 ? config : toConfigV2(config, ENVIRONMENT)).llm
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
