import * as openai from '@livekit/agents-plugin-openai'
import type { WorkerPipelineConfig } from '@monibot/types'
import OpenAI from 'openai'

/**
 * The SDK logs a failed request with the provider's answer, which can quote what the student said.
 * Keeps the status, which is all that retries and diagnosis need.
 */
async function fetchWithoutErrorDetails(
  input: string | URL | Request,
  init?: RequestInit
): Promise<Response> {
  const response = await fetch(input, init)
  if (response.ok) return response
  await response.body?.cancel()
  return Response.json(
    { error: { message: 'The hosted LLM refused the request' } },
    { status: response.status }
  )
}

export interface TutorLlmSettings {
  baseURL: string
  apiKey: string
  model: string
  temperature: number
  /** `null`: the parameter is not sent, as models without reasoning may reject it. */
  reasoningEffort: WorkerPipelineConfig['reasoningEffort']
  /** Outside this installation, whose errors may quote what was sent. */
  isHosted: boolean
}

export function createTutorLlm({
  baseURL,
  apiKey,
  model,
  temperature,
  reasoningEffort,
  isHosted,
}: TutorLlmSettings): openai.LLM {
  return new openai.LLM({
    client: new OpenAI({
      baseURL,
      apiKey,
      // The agent session retries, so that each attempt is measured.
      maxRetries: 0,
      ...(isHosted ? { fetch: fetchWithoutErrorDetails } : {}),
    }),
    model,
    temperature,
    ...(reasoningEffort ? { reasoningEffort } : {}),
  })
}
