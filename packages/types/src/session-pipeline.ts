import { z } from 'zod'
import { uuidSchema } from './common'
import { storedPipelineConfigSchema } from './pipeline-config'
import { pipelineConfigSchema } from './pipelines'

/** The version a session was created with, copied into it: the catalog may change afterwards. */
export const sessionPipelineSchema = z.object({
  versionId: uuidSchema,
  name: z.string().min(1),
  version: z.number().int().positive(),
  config: storedPipelineConfigSchema,
})
export type SessionPipeline = z.infer<typeof sessionPipelineSchema>

export const PIPELINE_AVAILABILITIES = [
  'available',
  /** Ollama answers, but a model of the pipeline is not installed. */
  'model_missing',
  /** Ollama does not answer. */
  'service_unavailable',
] as const

/** Researchers only: a version this deployment can run now. Its configuration never changes. */
export const pipelineVersionSchema = sessionPipelineSchema.omit({ versionId: true }).extend({
  id: uuidSchema,
  config: pipelineConfigSchema,
  /** The one the server uses when a request names neither a version nor a model. */
  isDefault: z.boolean(),
  availability: z.enum(PIPELINE_AVAILABILITIES),
})
export type PipelineVersion = z.infer<typeof pipelineVersionSchema>
