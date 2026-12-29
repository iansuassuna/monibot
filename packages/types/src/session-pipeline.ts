import { z } from 'zod'
import { uuidSchema } from './common'
import { CONNECTION_LOCATIONS, pipelineRefSchema, type SttMode } from './pipeline-adapters'
import { storedPipelineConfigSchema } from './pipeline-config'

/** The version a session was created with, copied into it: the catalog may change afterwards. */
export const sessionPipelineSchema = z.object({
  versionId: uuidSchema,
  name: z.string().min(1),
  version: z.number().int().positive(),
  config: storedPipelineConfigSchema,
})
export type SessionPipeline = z.infer<typeof sessionPipelineSchema>

/** Every session without a v2 pipeline transcribes speech that has ended. */
export const sttModeOf = (pipeline: Pick<SessionPipeline, 'config'> | null): SttMode =>
  pipeline?.config.schemaVersion === 2 ? pipeline.config.stt.mode : 'batch'

export const PIPELINE_AVAILABILITIES = [
  'available',
  /** The service answers, but a model of the pipeline is not installed. */
  'model_missing',
  /** A service of the installation does not answer. */
  'service_unavailable',
  /** A connection was disabled or lost its credential since it was published. */
  'needs_attention',
] as const

/** Researchers only: a version this deployment can run now. Its configuration never changes. */
export const pipelineVersionSchema = sessionPipelineSchema.omit({ versionId: true }).extend({
  id: uuidSchema,
  /** Connections of a v2 configuration, by revision, for people to read. Empty in v1. */
  services: z.record(
    pipelineRefSchema,
    z.object({
      name: z.string().min(1),
      host: z.string().min(1),
      location: z.enum(CONNECTION_LOCATIONS),
      /** Names of its voices by the code a configuration has, of the ones in use at least. */
      voiceNames: z.record(z.string(), z.string()).optional(),
    })
  ),
  /** The one the server uses when a request names neither a version nor a model. */
  isDefault: z.boolean(),
  availability: z.enum(PIPELINE_AVAILABILITIES),
})
export type PipelineVersion = z.infer<typeof pipelineVersionSchema>
