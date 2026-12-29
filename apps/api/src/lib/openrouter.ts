import type { PinnedFetch } from '@monibot/outbound'
import { type ModelProvider, modelDetailsSchema, modelProviderIdSchema } from '@monibot/types'
import { z } from 'zod'
import { tokenPricesSchema } from './connection-probe'
import { lenient, readBounded } from './service-answer'

const TIMEOUT_MS = 10_000

const providerListSchema = z.object({
  data: z.object({
    endpoints: z.array(
      z.object({
        tag: z.string(),
        provider_name: z.string().min(1),
        quantization: lenient(z.string().min(1)),
        context_length: lenient(modelDetailsSchema.shape.contextTokens),
        pricing: lenient(tokenPricesSchema),
        /** An empty list says nothing: every model accepts something. */
        supported_parameters: lenient(z.array(z.string()).min(1)),
      })
    ),
  }),
})

/** Who runs a model, or `undefined` when OpenRouter does not know it. The list is public. */
export async function listProviders(
  { endpoint, fetch }: { endpoint: string; fetch: PinnedFetch },
  model: string,
  timeoutMs = TIMEOUT_MS
): Promise<ModelProvider[] | undefined> {
  // The slash is part of the name and of the address; anything else must not become another path.
  const path = model.split('/').map(encodeURIComponent).join('/')
  if (model.split('/').some((part) => /^\.*$/.test(part))) return undefined
  const response = await fetch(`${endpoint}/models/${path}/endpoints`, {
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (response.status !== 200) {
    await response.body?.cancel()
    if (response.status === 404) return undefined
    throw new Error(`OpenRouter answered ${response.status}`)
  }
  const { data } = providerListSchema.parse(JSON.parse(await readBounded(response)))
  const providers = data.endpoints
    // One that cannot be asked for by name is no choice.
    .filter(({ tag }) => modelProviderIdSchema.safeParse(tag).success)
    .map(
      (listed): ModelProvider => ({
        id: listed.tag,
        name: listed.provider_name,
        quantization: listed.quantization === 'unknown' ? null : (listed.quantization ?? null),
        contextTokens: listed.context_length ?? null,
        pricePerMillionTokens: listed.pricing ?? null,
        acceptsTemperature: listed.supported_parameters?.includes('temperature') ?? null,
      })
    )
  return [...new Map(providers.map((provider) => [provider.id, provider])).values()]
}
