import * as openai from '@livekit/agents-plugin-openai'
import { type HostedLlm, hostedLlmFor, TUTOR_TEMPERATURE } from '@monibot/types'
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

interface TutorLlmOptions {
  hosted: HostedLlm | undefined
  ollamaUrl: string
}

/** The session's LLM: hosted when the session was recorded with the hosted model, else Ollama. */
export function createTutorLlm(model: string, { hosted, ollamaUrl }: TutorLlmOptions): openai.LLM {
  const target = hostedLlmFor(model, hosted)
  return new openai.LLM({
    client: new OpenAI({
      baseURL: target?.baseUrl ?? `${ollamaUrl}/v1`,
      apiKey: target?.apiKey ?? 'ollama',
      // The agent session retries, so that each attempt is measured.
      maxRetries: 0,
      ...(target ? { fetch: fetchWithoutErrorDetails } : {}),
    }),
    model,
    temperature: TUTOR_TEMPERATURE,
    ...(target?.reasoningEffort ? { reasoningEffort: target.reasoningEffort } : {}),
  })
}
