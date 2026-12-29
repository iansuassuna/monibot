import { z } from 'zod'
import { isoDateTimeSchema, uuidSchema } from './common'
import { CONNECTION_PROBLEMS, connectionSchema } from './connections'
import { pipelineConfigV2Schema, pipelineIssueSchema } from './pipeline-config'

const pipelineNameSchema = z.string().trim().min(1).max(80)
/** The draft on the screen: refused if someone else saved another meanwhile. */
const draftRevisionSchema = z.number().int().positive()

/** A published configuration. It never changes: another one is another version. */
export const publishedVersionSchema = z.object({
  id: uuidSchema,
  version: z.number().int().positive(),
  name: z.string().min(1),
  config: pipelineConfigV2Schema,
  createdAt: isoDateTimeSchema,
})
export type PublishedVersion = z.infer<typeof publishedVersionSchema>

/** Researchers only: a pipeline made in MoniBot, with the draft being worked on. */
export const managedPipelineSchema = z.object({
  id: uuidSchema,
  name: z.string().min(1),
  draft: pipelineConfigV2Schema,
  draftRevision: draftRevisionSchema,
  /** What is wrong with the draft, given the connections as they are now. */
  draftIssues: z.array(pipelineIssueSchema),
  /** What new sessions get, or `null` before the first publication. */
  published: publishedVersionSchema.extend({ issues: z.array(pipelineIssueSchema) }).nullable(),
  /** Whether publishing the draft would change what new sessions get. */
  hasUnpublishedChanges: z.boolean(),
  /** Already chosen when a session is created, and what the playground answers with. */
  isDefault: z.boolean(),
  archived: z.boolean(),
  updatedAt: isoDateTimeSchema,
})
export type ManagedPipeline = z.infer<typeof managedPipelineSchema>

/** What the editor offers, and what a draft is checked against. */
export const pipelineEditorCatalogSchema = z.object({
  /** Old revisions included: a version may still name one. */
  connections: z.array(connectionSchema),
  /** Current revision of each connection, the ones a new choice may use. */
  currentRevisionIds: z.array(z.string()),
  indexedEmbeddingModel: z.string().min(1),
  /** The installation's own pipelines, to start another from. */
  templates: z.array(
    z.object({ versionId: uuidSchema, name: z.string().min(1), config: pipelineConfigV2Schema })
  ),
})
export type PipelineEditorCatalog = z.infer<typeof pipelineEditorCatalogSchema>

export const createManagedPipelineSchema = z.object({
  name: pipelineNameSchema,
  config: pipelineConfigV2Schema,
})
export type CreateManagedPipeline = z.infer<typeof createManagedPipelineSchema>

export const savePipelineDraftSchema = createManagedPipelineSchema.extend({
  draftRevision: draftRevisionSchema,
})
export type SavePipelineDraft = z.infer<typeof savePipelineDraftSchema>

export const publishPipelineSchema = z.object({ draftRevision: draftRevisionSchema })
export type PublishPipeline = z.infer<typeof publishPipelineSchema>

export const restorePipelineVersionSchema = publishPipelineSchema.extend({ versionId: uuidSchema })
export type RestorePipelineVersion = z.infer<typeof restorePipelineVersionSchema>

export const archivePipelineSchema = z.object({ archived: z.boolean() })
export type ArchivePipeline = z.infer<typeof archivePipelineSchema>

export const setDefaultPipelineSchema = z.object({ isDefault: z.boolean() })
export type SetDefaultPipeline = z.infer<typeof setDefaultPipelineSchema>

/** What stopped a stage from working in a test, besides what stops its connection. */
export const STAGE_PROBLEMS = [
  ...CONNECTION_PROBLEMS,
  /** It understood the request and refused it: usually the model's name or a parameter. */
  'request_refused',
  /** No credit left, or too many requests. */
  'limit_reached',
] as const
export type StageProblem = (typeof STAGE_PROBLEMS)[number]

/**
 * One short request to each service of a draft. Nothing that a service answered is in here, and
 * nothing is stored: it is a check, not a measurement.
 */
export const pipelineTestSchema = z.object({
  stages: z.array(
    z.object({
      stage: z.enum(['stt', 'embeddings', 'llm', 'tts']),
      problem: z.enum(STAGE_PROBLEMS).nullable(),
    })
  ),
})
export type PipelineTest = z.infer<typeof pipelineTestSchema>
