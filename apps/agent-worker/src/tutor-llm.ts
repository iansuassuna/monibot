import * as openai from '@livekit/agents-plugin-openai'
import type { PinnedFetch } from '@monibot/outbound'
import { openRouterRouting, type WorkerPipelineConfig } from '@monibot/types'
import OpenAI from 'openai'
import { hidingErrorDetails, withExactParameters } from './provider-fetch'

export interface TutorLlmSettings {
  baseURL: string
  apiKey: string
  model: string
  /** `null`: the parameter is not sent. */
  temperature: number | null
  /** `null`: the parameter is not sent, as models without reasoning may reject it. */
  reasoningEffort: WorkerPipelineConfig['reasoningEffort']
  /** On OpenRouter, the only one that may run the model. Needs `sendsExactly`. */
  provider?: string
  /** Outside this installation, whose errors may quote what was sent. */
  isHosted: boolean
  fetch?: PinnedFetch
  /** Not in v1, whose sessions keep whatever the plugin makes of the parameters. */
  sendsExactly?: boolean
}

export function createTutorLlm({
  baseURL,
  apiKey,
  model,
  temperature,
  reasoningEffort,
  provider,
  isHosted,
  fetch: send = (input, init) => fetch(input, init),
  sendsExactly = false,
}: TutorLlmSettings): openai.LLM {
  const reported = isHosted ? hidingErrorDetails(send) : send
  return new openai.LLM({
    client: new OpenAI({
      baseURL,
      apiKey,
      // The agent session retries, so that each attempt is measured.
      maxRetries: 0,
      fetch: sendsExactly
        ? withExactParameters(reported, {
            temperature,
            reasoning_effort: reasoningEffort,
            ...(provider ? { provider: openRouterRouting(provider) } : {}),
          })
        : reported,
    }),
    model,
    ...(temperature === null ? {} : { temperature }),
    ...(reasoningEffort ? { reasoningEffort } : {}),
  })
}
