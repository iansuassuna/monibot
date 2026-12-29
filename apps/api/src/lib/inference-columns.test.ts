import { expect, test } from 'bun:test'
import { INFERENCE_COLUMNS, inferenceColumns } from './inference-columns'

test('v2 fills every column that v1 had, so no analysis finds a hole', () => {
  const stage = { adapterId: 'a', connectionRevisionId: 'r', model: 'm' }
  const row = inferenceColumns({
    codeVersion: 'abc',
    agentsVersion: '1',
    promptVersion: 'p',
    preemptiveGeneration: false,
    llmProvider: 'ollama',
    config: {
      schemaVersion: 2,
      vad: { adapterId: 'silero' },
      stt: { ...stage, language: 'pt', mode: 'batch' },
      retrieval: { embeddings: stage, topK: 4, minScore: 0 },
      llm: { ...stage, temperature: 0, reasoningEffort: 'low', provider: 'groq' },
      tts: { ...stage, voice: 'faber', sampleRateHz: 24_000 },
    },
  })
  expect(Object.keys(row).sort()).toEqual([...INFERENCE_COLUMNS].sort())
  expect(Object.entries(row).filter(([, value]) => value === null)).toEqual([])
})
