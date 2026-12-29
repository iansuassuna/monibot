import { z } from 'zod'
import { modelDetailsSchema } from './pipeline-adapters'

/** The one service told apart by its address: it lists its models to anyone and has its own ways. */
export function isOpenRouter(endpoint: string): boolean {
  const { hostname } = new URL(endpoint)
  return hostname === 'openrouter.ai' || hostname.endsWith('.openrouter.ai')
}

/** A company that runs a model, and the version it runs when it has several: `deepinfra/fp8`. */
export const modelProviderIdSchema = z
  .string()
  .max(100)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9._-]+)*$/)

/** `null`: OpenRouter does not say. */
export const modelProviderSchema = modelDetailsSchema
  .pick({ contextTokens: true, pricePerMillionTokens: true, acceptsTemperature: true })
  .extend({
    id: modelProviderIdSchema,
    name: z.string().min(1),
    /** How far the model's numbers were rounded, such as `fp8`, which changes its answers. */
    quantization: z.string().min(1).nullable(),
  })
export type ModelProvider = z.infer<typeof modelProviderSchema>

export const modelProvidersQuerySchema = z.object({ model: z.string().trim().min(1).max(200) })
export type ModelProvidersQuery = z.infer<typeof modelProvidersQuerySchema>

/**
 * What makes OpenRouter use this provider alone. By itself it picks one for every request, takes
 * another when one fails, and drops in silence what the one it picked does not support.
 */
export const openRouterRouting = (provider: string) => ({
  only: [provider],
  allow_fallbacks: false,
  require_parameters: true,
})
