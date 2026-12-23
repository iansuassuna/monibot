import { z } from 'zod'
import { LLM_REASONING_EFFORTS } from './llm'

/**
 * What the agent worker answers with besides the session's LLM. Anything here can change answers or
 * latencies, so each session records it and a change midway through the study shows up in its data.
 */
export const workerInferenceConfigSchema = z.object({
  /** Commit the worker runs, with `-dirty` when files differ from it; `null` when unknown. */
  codeVersion: z.string().min(1).nullable(),
  agentsVersion: z.string().min(1),
  /** Hash of the prompts' text: it changes with them, even if nobody remembers to say so. */
  promptVersion: z.string().min(1),
  /** `ollama`, or the host of the hosted service. */
  llmProvider: z.string().min(1),
  temperature: z.number().min(0),
  reasoningEffort: z.enum(LLM_REASONING_EFFORTS).nullable(),
  /** The LLM starts before the student is known to have finished speaking. */
  preemptiveGeneration: z.boolean(),
  sttModel: z.string().min(1),
  sttLanguage: z.string().min(1),
  ttsModel: z.string().min(1),
  retrievalTopK: z.number().int().positive(),
  retrievalMinScore: z.number().min(0).max(1),
})
export type WorkerInferenceConfig = z.infer<typeof workerInferenceConfigSchema>

/** The worker's configuration plus the API's part. Retrieval settings only matter with RAG. */
export const inferenceConfigSchema = workerInferenceConfigSchema.extend({
  embeddingModel: z.string().min(1),
})
export type InferenceConfig = z.infer<typeof inferenceConfigSchema>
