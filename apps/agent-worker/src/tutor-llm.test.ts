import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { initializeLogger, llm } from '@livekit/agents'
import { resolveInference } from './resolved-inference'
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

/** Stands for both servers: Ollama under `/ollama`, the hosted provider under `/hosted`. */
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

const sources = {
  env: {
    OLLAMA_BASE_URL: `${server.url}ollama`,
    SPEACHES_BASE_URL: `${server.url}speech`,
    WHISPER_MODEL: 'whisper',
    STT_LANGUAGE: 'pt',
    TTS_MODEL: 'piper',
  },
  hosted: {
    baseUrl: `${server.url}hosted/v1`,
    apiKey: 'secret-key',
    model: 'vendor/model',
    reasoningEffort: 'none' as const,
  },
}

async function ask(model: string, changes: Partial<TutorLlmSettings> = {}) {
  const tutor = createTutorLlm({ ...resolveInference(model, sources).settings.llm, ...changes })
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
  test('sends a session with the hosted model to the provider, with its key', async () => {
    expect((await ask('vendor/model')).answer).toBe('Oi')
    expect(received).toEqual([
      {
        path: '/hosted/v1/chat/completions',
        auth: 'Bearer secret-key',
        model: 'vendor/model',
        effort: 'none',
      },
    ])
  })

  test('keeps an earlier session in Ollama, without the hosted key or reasoning setting', async () => {
    expect((await ask('llama3.1:8b')).answer).toBe('Oi')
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
    const answer = await ask('vendor/model', { sendsExactly: true, provider: 'deepinfra/fp8' })
    expect(answer.answer).toBe('Oi')
    expect(received[0]?.routing).toEqual({
      only: ['deepinfra/fp8'],
      allow_fallbacks: false,
      require_parameters: true,
    })
  })

  test("keeps the provider's words out of the errors the SDK logs", async () => {
    refuse = true
    const { errors } = await ask('vendor/model')
    const [event] = errors as { error: Error & { statusCode: number; body: unknown } }[]
    expect(event?.error.statusCode).toBe(403)
    expect(`${event?.error.message} ${event?.error.stack} ${JSON.stringify(event)}`).not.toContain(
      SPOKEN
    )
  })
})
