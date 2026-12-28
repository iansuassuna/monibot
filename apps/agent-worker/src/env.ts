import { parseTrustedEndpoints } from '@monibot/outbound'
import { hostedLlmEnvSchema, speechEnvSchema } from '@monibot/types'
import { z } from 'zod'

const envSchema = z.object({
  LIVEKIT_URL: z.url(),
  LIVEKIT_API_KEY: z.string().min(1),
  LIVEKIT_API_SECRET: z.string().min(1),
  LIVEKIT_AGENT_NAME: z.string().min(1).default('monibot'),
  API_INTERNAL_URL: z.url().default('http://localhost:3001'),
  AGENT_SECRET: z.string().min(16),
  OLLAMA_BASE_URL: z.url().default('http://localhost:11434'),
  /** OpenAI-compatible speech server (speaches): faster-whisper STT + Piper TTS. */
  SPEACHES_BASE_URL: z.url().default('http://localhost:8000'),
  ...speechEnvSchema.shape,
  /** Commit being run, recorded with each session; the scripts that start the worker set it. */
  APP_COMMIT: z.preprocess((value) => (value === '' ? undefined : value), z.string().optional()),
})

export type WorkerEnv = z.infer<typeof envSchema>

/** The only place in apps/agent-worker that reads `process.env`. */
export const env: WorkerEnv = envSchema.parse(process.env)

/** Set when sessions recorded with its model use a hosted LLM instead of Ollama's. */
export const hostedLlm = hostedLlmEnvSchema.parse(process.env)

/** Private or plain HTTP services a connection may point to; the environment's own need no entry. */
export const trustedEndpoints = parseTrustedEndpoints(process.env.TRUSTED_ENDPOINTS)
