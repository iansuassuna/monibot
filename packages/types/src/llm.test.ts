import { describe, expect, test } from 'bun:test'
import { hostedLlmEnvSchema, hostedLlmFor } from './llm'

const complete = {
  LLM_BASE_URL: 'https://llm.example/api/v1/',
  LLM_API_KEY: 'key',
  LLM_MODEL: 'vendor/model',
}

describe('hosted LLM settings', () => {
  test('are off when absent or left empty, as Compose passes them', () => {
    expect(hostedLlmEnvSchema.parse({})).toBeUndefined()
    expect(
      hostedLlmEnvSchema.parse({ LLM_BASE_URL: '', LLM_API_KEY: '', LLM_MODEL: '' })
    ).toBeUndefined()
  })

  test.each(['LLM_BASE_URL', 'LLM_API_KEY', 'LLM_MODEL'])(
    'name %s when only it is missing',
    (name) => {
      const result = hostedLlmEnvSchema.safeParse({ ...complete, [name]: '' })
      expect(result.error?.issues.map((issue) => issue.path)).toEqual([[name]])
    }
  )

  test('name every variable that is absent, instead of falling back to the local model', () => {
    const result = hostedLlmEnvSchema.safeParse({ LLM_MODEL: 'vendor/model' })
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([
      ['LLM_BASE_URL'],
      ['LLM_API_KEY'],
    ])
  })

  test('leave the reasoning effort out when it is empty and refuse an unknown one', () => {
    expect(
      hostedLlmEnvSchema.parse({ ...complete, LLM_REASONING_EFFORT: '' })?.reasoningEffort
    ).toBeUndefined()
    expect(hostedLlmEnvSchema.safeParse({ ...complete, LLM_REASONING_EFFORT: 'off' }).success).toBe(
      false
    )
  })

  test('drop the trailing slash, so paths can be appended', () => {
    expect(hostedLlmEnvSchema.parse(complete)?.baseUrl).toBe('https://llm.example/api/v1')
  })
})

describe('hostedLlmFor', () => {
  const hosted = hostedLlmEnvSchema.parse(complete)

  test('keeps sessions recorded with a local model local', () => {
    expect(hostedLlmFor('llama3.1:8b', hosted)).toBeUndefined()
    expect(hostedLlmFor('vendor/model', hosted)).toEqual(hosted)
  })

  test('sends nothing out once the hosted model is turned off', () => {
    expect(hostedLlmFor('vendor/model', undefined)).toBeUndefined()
  })
})
