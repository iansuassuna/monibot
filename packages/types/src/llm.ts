import { z } from 'zod'

/** Sampling temperature of the tutor, the same in calls and in the playground. */
export const TUTOR_TEMPERATURE = 0.4

/** `llmProvider` of a model that runs in the deployment's own Ollama; any other value is a host. */
export const LOCAL_LLM_PROVIDER = 'ollama'

export const LLM_REASONING_EFFORTS = ['none', 'minimal', 'low', 'medium', 'high'] as const
export type ReasoningEffort = (typeof LLM_REASONING_EFFORTS)[number]

/** Reads `KEY=` (present but empty, as in `.env` and Compose) as not set. */
const optionalEnv = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional())

/**
 * A hosted, OpenAI-compatible LLM that replaces the local Ollama one for new sessions. Parsed by
 * the API and the agent worker, which must agree on it. The first three go together or not at all.
 */
export const hostedLlmEnvSchema = z
  .object({
    /** Includes the version path, e.g. `https://openrouter.ai/api/v1`. */
    LLM_BASE_URL: optionalEnv(z.url()),
    LLM_API_KEY: optionalEnv(z.string().min(1)),
    LLM_MODEL: optionalEnv(z.string().trim().min(1)),
    /** For models that reason before answering, which adds seconds of silence to a call. */
    LLM_REASONING_EFFORT: optionalEnv(z.enum(LLM_REASONING_EFFORTS)),
  })
  .transform((env, ctx): HostedLlm | undefined => {
    const { LLM_BASE_URL: baseUrl, LLM_API_KEY: apiKey, LLM_MODEL: model } = env
    if (baseUrl && apiKey && model) {
      return {
        baseUrl: baseUrl.replace(/\/+$/, ''),
        apiKey,
        model,
        reasoningEffort: env.LLM_REASONING_EFFORT,
      }
    }
    if (!(baseUrl || apiKey || model)) return undefined
    // Not `Object.entries(env)`: it lacks the variables that are absent.
    for (const name of ['LLM_BASE_URL', 'LLM_API_KEY', 'LLM_MODEL'] as const) {
      if (env[name]) continue
      ctx.addIssue({
        code: 'custom',
        path: [name],
        message: 'Set LLM_BASE_URL, LLM_API_KEY and LLM_MODEL together, or none of them',
      })
    }
    return undefined
  })

export interface HostedLlm {
  baseUrl: string
  apiKey: string
  model: string
  /** Unset: the parameter is not sent, as models without reasoning may reject it. */
  reasoningEffort?: ReasoningEffort | undefined
}

/**
 * The model recorded in a session decides where it runs: only the configured hosted model leaves
 * this machine, and every other one stays in Ollama, so a session never changes model midway.
 */
export function hostedLlmFor(model: string, hosted: HostedLlm | undefined): HostedLlm | undefined {
  return hosted?.model === model ? hosted : undefined
}
