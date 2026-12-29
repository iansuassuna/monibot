import { createLogger } from '@monibot/logger'
import type { PipelineConfigV2 } from '@monibot/types'
import { z } from 'zod'
import { readBounded } from '../lib/connection-probe'
import { HttpError, upstreamUnavailable } from '../lib/http-error'
import { llmParameters, openAiRoot } from '../lib/stage-check'
import { openService } from './connections.service'

const logger = createLogger('LlmService')

const TIMEOUT_MS = 60_000
/** A model of this server may have to be loaded first. */
const LOCAL_TIMEOUT_MS = 180_000

const completionSchema = z.object({
  choices: z.tuple([z.object({ message: z.object({ content: z.string() }) })]).rest(z.unknown()),
})

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** Answers outside a session with a pipeline's LLM; returns the wall-clock generation time too. */
export async function chat(llm: PipelineConfigV2['llm'], messages: readonly ChatMessage[]) {
  const service = await openService(llm.connectionRevisionId)
  if ('problem' in service) {
    throw new HttpError(409, 'PIPELINE_UNAVAILABLE', 'The connection of the LLM cannot be used', {
      reason: 'needs_attention',
    })
  }
  const start = performance.now()
  let status: number
  let body: string
  try {
    const response = await service.fetch(`${openAiRoot(service)}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(service.credential ? { authorization: `Bearer ${service.credential}` } : {}),
      },
      body: JSON.stringify({ ...llmParameters(llm), messages }),
      signal: AbortSignal.timeout(service.adapterId === 'ollama' ? LOCAL_TIMEOUT_MS : TIMEOUT_MS),
      keepalive: false,
    })
    status = response.status
    body = await readBounded(response)
  } catch (error) {
    logger.error('The LLM did not answer', {
      connectionRevisionId: llm.connectionRevisionId,
      error,
    })
    throw upstreamUnavailable('LLM', error)
  }
  const answer = status === 200 ? readAnswer(body) : undefined
  if (answer === undefined) {
    // Only the status: a provider's error can quote the question.
    logger.error('The LLM returned no answer', {
      connectionRevisionId: llm.connectionRevisionId,
      status,
    })
    throw upstreamUnavailable('LLM')
  }
  return { content: answer, latencyMs: Math.round(performance.now() - start) }
}

function readAnswer(body: string): string | undefined {
  try {
    return completionSchema.parse(JSON.parse(body)).choices[0].message.content
  } catch {
    return undefined
  }
}
