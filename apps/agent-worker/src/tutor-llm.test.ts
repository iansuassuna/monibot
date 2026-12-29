import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { initializeLogger, llm } from '@livekit/agents'
import { createTutorLlm, type TutorLlmSettings } from './tutor-llm'

initializeLogger({ pretty: false, level: 'silent' })

const SPOKEN = 'minha dúvida sobre laços'
interface Received {
  path: string
  auth: string | null
  model: unknown
  effort: unknown
  routing?: unknown
}
const received: Received[] = []
let refuse = false

const server = Bun.serve({
  port: 0,
  async fetch(request) {
    const body = (await request.json()) as Record<string, unknown>
    received.push({
      path: new URL(request.url).pathname,
      auth: request.headers.get('authorization'),
      model: body.model,
      effort: body.reasoning_effort,
      routing: body.provider,
    })
    if (refuse) return Response.json({ error: { message: `flagged: ${SPOKEN}` } }, { status: 403 })
    const chunk = { id: 'c', object: 'chat.completion.chunk', created: 0, model: 'm' }
    const choices = [{ index: 0, delta: { role: 'assistant', content: 'Oi' }, finish_reason: null }]
    return new Response(`data: ${JSON.stringify({ ...chunk, choices })}\n\ndata: [DONE]\n\n`, {
      headers: { 'content-type': 'text/event-stream' },
    })
  },
})
afterAll(() => server.stop(true))
beforeEach(() => {
  received.length = 0
  refuse = false
})

const LOCAL: TutorLlmSettings = {
  baseURL: `${server.url}ollama/v1`,
  apiKey: 'ollama',
  model: 'llama3.1:8b',
  temperature: 0.4,
  reasoningEffort: null,
  isHosted: false,
}
const HOSTED: TutorLlmSettings = {
  ...LOCAL,
  baseURL: `${server.url}hosted/v1`,
  apiKey: 'secret-key',
  model: 'vendor/model',
  reasoningEffort: 'none',
  isHosted: true,
}

async function ask(settings: TutorLlmSettings) {
  const tutor = createTutorLlm(settings)
  const errors: unknown[] = []
  tutor.on('error', (event) => errors.push(event))
  const chatCtx = llm.ChatContext.empty()
  chatCtx.addMessage({ role: 'user', content: SPOKEN })
  const stream = tutor.chat({
    chatCtx,
    connOptions: { maxRetry: 0, retryIntervalMs: 0, timeoutMs: 5_000 },
  })
  let answer = ''
  for await (const chunk of stream) answer += chunk.delta?.content ?? ''
  return { answer, errors }
}

describe('createTutorLlm', () => {
  test('asks the service of the settings, with its key and reasoning effort', async () => {
    expect((await ask(HOSTED)).answer).toBe('Oi')
    expect(received).toEqual([
      {
        path: '/hosted/v1/chat/completions',
        auth: 'Bearer secret-key',
        model: 'vendor/model',
        effort: 'none',
      },
    ])
  })

  test('leaves the reasoning effort out when there is none to send', async () => {
    expect((await ask(LOCAL)).answer).toBe('Oi')
    expect(received).toEqual([
      {
        path: '/ollama/v1/chat/completions',
        auth: 'Bearer ollama',
        model: 'llama3.1:8b',
        effort: undefined,
      },
    ])
  })

  test('asks OpenRouter for the chosen provider alone, without a substitute', async () => {
    const answer = await ask({ ...HOSTED, sendsExactly: true, provider: 'deepinfra/fp8' })
    expect(answer.answer).toBe('Oi')
    expect(received[0]?.routing).toEqual({
      only: ['deepinfra/fp8'],
      allow_fallbacks: false,
      require_parameters: true,
    })
  })

  test("keeps the provider's words out of the errors the SDK logs", async () => {
    refuse = true
    const { errors } = await ask(HOSTED)
    const [event] = errors as { error: Error & { statusCode: number; body: unknown } }[]
    expect(event?.error.statusCode).toBe(403)
    expect(`${event?.error.message} ${event?.error.stack} ${JSON.stringify(event)}`).not.toContain(
      SPOKEN
    )
  })
})
