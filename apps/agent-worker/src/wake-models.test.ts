import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import type { ModelSettings } from './resolved-inference'
import { wakeModels } from './wake-models'

let loaded: unknown = { models: [] }
let status = 200
const received: { path: string; body: unknown }[] = []
const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const path = new URL(request.url).pathname
    if (path.endsWith('/api/ps')) return Response.json(loaded)
    const body = path.endsWith('/transcriptions')
      ? { model: (await request.formData()).get('model') }
      : await request.json()
    received.push({ path, body })
    return Response.json({ text: 'Obrigado.' }, { status })
  },
})
afterAll(() => server.stop(true))
beforeEach(() => {
  loaded = { models: [] }
  status = 200
  received.length = 0
})

const at = (path: string) => ({ baseURL: `${server.url.origin}${path}`, apiKey: 'local' })
const whisper = {
  ...at('/voz/v1'),
  adapterId: 'speaches',
  mode: 'batch',
  model: 'whisper',
  language: 'pt',
} as const satisfies ModelSettings['stt']
const llama = {
  ...at('/ollama/v1'),
  adapterId: 'ollama',
  model: 'llama',
  temperature: null,
  reasoningEffort: null,
  isHosted: false,
} as const satisfies ModelSettings['llm']

describe('wakeModels', () => {
  test('loads what is idle, and asks Ollama for no answer', async () => {
    await wakeModels({ stt: whisper, llm: llama })
    expect(received.toSorted((a, b) => a.path.localeCompare(b.path))).toEqual([
      { path: '/ollama/api/generate', body: { model: 'llama', stream: false } },
      { path: '/voz/v1/audio/transcriptions', body: { model: 'whisper' } },
    ])
  })

  test('a Whisper already loaded is left alone: another student may be using it', async () => {
    loaded = { models: ['outro', 'whisper'] }
    await wakeModels({ stt: whisper, llm: { ...llama, adapterId: 'openai-compatible' } })
    expect(received).toEqual([])
  })

  test('not knowing what is loaded is no reason to leave the first question waiting', async () => {
    loaded = 'outra versão'
    await wakeModels({ stt: whisper, llm: { ...llama, adapterId: 'openai-compatible' } })
    expect(received).toHaveLength(1)
  })

  test('never spends requests of a service that charges for them', async () => {
    await wakeModels({
      stt: { ...whisper, adapterId: 'openai-compatible' },
      llm: { ...llama, adapterId: 'openai-compatible' },
    })
    expect(received).toEqual([])
  })

  test('a model that does not load does not stop the call', async () => {
    status = 500
    await wakeModels({ stt: whisper, llm: llama })
    const nobody = { baseURL: 'http://127.0.0.1:9/v1' }
    await wakeModels({ stt: { ...whisper, ...nobody }, llm: { ...llama, ...nobody } })
    expect(received).toHaveLength(2)
  })
})
