import { parseTrustedEndpoints } from '@monibot/outbound'
import { hostedLlmEnvSchema, speechEnvSchema } from '@monibot/types'
import { z } from 'zod'
import { createVault, parseVaultKeys } from './lib/credential-vault'
import { createSessionGrants } from './lib/session-grant'

const envSchema = z.object({
  /** What the worker runs, to show and validate it: both must have the same values. */
  ...speechEnvSchema.shape,
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(3001),
  WEB_ORIGIN: z.url(),
  AGENT_SECRET: z.string().min(16, 'AGENT_SECRET must be at least 16 characters'),
  OLLAMA_BASE_URL: z.url().default('http://localhost:11434'),
  /** Only to show and check it: the worker is the one that uses it, and must have the same. */
  SPEACHES_BASE_URL: z.url().default('http://localhost:8000'),
  OLLAMA_EMBED_MODEL: z.string().min(1).default('nomic-embed-text-v2-moe'),
  OLLAMA_LLM_MODEL: z.string().min(1).default('llama3.1:8b'),
  /** `off` where Ollama only embeds: its LLM is then not downloaded, loaded nor the default. */
  LOCAL_LLM: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.enum(['on', 'off']).default('on')
  ),
  /**
   * GPU layers for the embedding model; `0` keeps it on the CPU so it never evicts the LLM from a
   * small GPU (each eviction reloads the LLM and adds seconds to the measured latencies).
   */
  OLLAMA_EMBED_NUM_GPU: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.coerce.number().int().min(0).optional()
  ),
  /** LiveKit as reached by this server (server SDK calls). */
  LIVEKIT_URL: z.url(),
  LIVEKIT_API_KEY: z.string().min(1),
  LIVEKIT_API_SECRET: z.string().min(1),
  LIVEKIT_AGENT_NAME: z.string().min(1).default('monibot'),
  MATRIX_WEBHOOK_SECRET: z.string().min(16, 'MATRIX_WEBHOOK_SECRET must be at least 16 characters'),
  /** Homeserver client-server API, used as the appservice to show the agent in calls. */
  MATRIX_HOMESERVER_URL: z.url().default('http://127.0.0.1:8008'),
  /** Appservice `as_token`: the API creates the call rooms and the students' accounts with it. */
  MATRIX_AS_TOKEN: z.string().min(16, 'MATRIX_AS_TOKEN must be at least 16 characters'),
  /** Homeserver as reached by browsers (students' Element Call); defaults to MATRIX_HOMESERVER_URL. */
  MATRIX_PUBLIC_URL: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.url().optional()
  ),
  /**
   * Element Call as reached by browsers. 127.0.0.1, not localhost: under rootless Podman
   * `localhost` resolves to ::1 and the connection is reset.
   */
  ELEMENT_CALL_URL: z.url().default('http://127.0.0.1:8090'),
  /** The appservice's `sender_localpart` user (docker/synapse/monibot-appservice.template.yaml). */
  MATRIX_BOT_USER_ID: z
    .string()
    .regex(/^@[^:]+:.+$/, 'Expected a Matrix user ID like @monibot:localhost')
    .default('@monibot:localhost'),
})

export type Env = z.infer<typeof envSchema>

/** The only place in apps/api that reads `process.env` (DATABASE_URL and BETTER_AUTH_* are read by their packages). */
export const env: Env = envSchema.parse(process.env)

/** Set when the environment has a hosted LLM, which new sessions then use instead of Ollama's. */
export const hostedLlm = hostedLlmEnvSchema.parse(process.env)

export const defaultLlmModel = hostedLlm?.model ?? env.OLLAMA_LLM_MODEL

/**
 * Seals the keys of the connections researchers add; undefined without `CONNECTIONS_KEYS`, and then
 * none can be added. Not part of `env`, and never given to the worker.
 */
const vaultKeys = parseVaultKeys(process.env.CONNECTIONS_KEYS)

export const credentialVault = createVault(vaultKeys)

export const sessionGrants = createSessionGrants(vaultKeys)

/** Private or plain HTTP services a connection may point to; the environment's own need no entry. */
export const trustedEndpoints = parseTrustedEndpoints(process.env.TRUSTED_ENDPOINTS)
