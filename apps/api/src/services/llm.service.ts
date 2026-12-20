import { createLogger } from '@monibot/logger'
import { type HostedLlm, TUTOR_TEMPERATURE } from '@monibot/types'
import { z } from 'zod'
import { defaultLlmModel, hostedLlm } from '../env'
import { upstreamUnavailable } from '../lib/http-error'
import { type ChatMessage, ollamaChat } from './ollama.service'

const logger = createLogger('LlmService')

const HOSTED_TIMEOUT_MS = 60_000

const completionSchema = z.object({
  choices: z.tuple([z.object({ message: z.object({ content: z.string() }) })]).rest(z.unknown()),
})

async function hostedChat(hosted: HostedLlm, messages: readonly ChatMessage[]): Promise<string> {
  let response: Response
  let body: unknown
  try {
    response = await fetch(`${hosted.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${hosted.apiKey}` },
      body: JSON.stringify({
        model: hosted.model,
        messages,
        temperature: TUTOR_TEMPERATURE,
        reasoning_effort: hosted.reasoningEffort,
      }),
      signal: AbortSignal.timeout(HOSTED_TIMEOUT_MS),
    })
    body = await response.json().catch(() => undefined)
  } catch (error) {
    logger.error('Hosted LLM request failed', { error })
    throw upstreamUnavailable('Hosted LLM', error)
  }
  const parsed = completionSchema.safeParse(body)
  if (!response.ok || !parsed.success) {
    // Only the status: a provider's error can quote the question.
    logger.error('Hosted LLM returned no answer', { status: response.status })
    throw upstreamUnavailable('Hosted LLM')
  }
  return parsed.data.choices[0].message.content
}

/** Answers with the deployment's default LLM; returns the wall-clock generation time too. */
export async function chat(messages: readonly ChatMessage[]) {
  const start = performance.now()
  const content = hostedLlm
    ? await hostedChat(hostedLlm, messages)
    : await ollamaChat(messages, defaultLlmModel)
  return { content, latencyMs: Math.round(performance.now() - start) }
}
