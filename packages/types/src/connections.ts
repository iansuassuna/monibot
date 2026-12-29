import { z } from 'zod'
import { uuidSchema } from './common'
import { type HostedLlm, LOCAL_LLM_PROVIDER } from './llm'
import {
  type AdapterDescriptor,
  CONNECTED_STAGES,
  type ConnectedStage,
  connectionVoiceSchema,
  modelOptionSchema,
  PIPELINE_ADAPTERS,
  type PipelineConnection,
  pipelineConnectionSchema,
  pipelineRefSchema,
} from './pipeline-adapters'

/** Protocols a researcher can add a connection for. */
export const MANAGED_ADAPTER_IDS = [
  'openai-compatible',
  'speaches',
  'ollama',
  'elevenlabs',
] as const
export type ManagedAdapterId = (typeof MANAGED_ADAPTER_IDS)[number]

const isConnected = (
  adapter: AdapterDescriptor
): adapter is Extract<AdapterDescriptor, { stage: ConnectedStage }> =>
  CONNECTED_STAGES.some((stage) => stage === adapter.stage)

/**
 * Stages a connection of this adapter can serve. They come from what the code implements, never
 * from what the service claims. Embeddings stay with the environment's Ollama, which has the index.
 */
export function stagesOfConnection(adapterId: string, isManaged: boolean): ConnectedStage[] {
  return PIPELINE_ADAPTERS.filter(isConnected)
    .filter(({ id, stage }) => id === adapterId && !(isManaged && stage === 'embeddings'))
    .map(({ stage }) => stage)
}

/** What the last test of a connection found wrong. */
export const CONNECTION_PROBLEMS = [
  /** Refused by the installation's own rules, before anything was sent. */
  'invalid',
  'https_required',
  'private_address',
  'redirected',
  /** The name does not resolve. */
  'not_found',
  'unreachable',
  'timeout',
  /** Its TLS certificate is not valid for that name. */
  'certificate',
  'credential_missing',
  /** The stored credential cannot be opened: the key that sealed it is gone. */
  'credential_unreadable',
  'unauthorized',
  /** It answers, but the protocol is not at this address (often a missing `/v1`). */
  'wrong_path',
  'bad_status',
  'bad_response',
] as const
export type ConnectionProblem = (typeof CONNECTION_PROBLEMS)[number]

/** Researchers only. */
export const connectionSchema = pipelineConnectionSchema.extend({
  /** Which revision this is; `null` in the environment's, which have no history. */
  revision: z.number().int().positive().nullable(),
  problem: z.enum(CONNECTION_PROBLEMS).nullable(),
  /**
   * Whether the last test proved the credential. A service that lists its models to anyone proves
   * nothing: a wrong key shows up only when a pipeline runs. `null` when there is none to prove.
   */
  credentialProved: z.boolean().nullable(),
  /** What the last test found it offers. */
  models: z.array(modelOptionSchema),
  /**
   * Voices that belong to the account and not to a model. `null` when the service has none of the
   * kind, or was last tested before 2026-12-29; empty when the credential may not list them.
   */
  voices: z.array(connectionVoiceSchema).nullable(),
})
export type Connection = z.infer<typeof connectionSchema>

export const connectionListSchema = z.object({
  connections: z.array(connectionSchema),
  /** False without `CONNECTIONS_KEYS`: a credential could not be stored safely. */
  canAdd: z.boolean(),
  /** Names of the published pipelines that use each connection, by its id. */
  usage: z.record(z.string(), z.array(z.string())),
})
export type ConnectionList = z.infer<typeof connectionListSchema>

const connectionNameSchema = z.string().trim().min(1).max(80)
const endpointInputSchema = z.string().trim().min(1).max(500)
/** Goes in a header: nothing that could end it. */
const credentialInputSchema = z
  .string()
  .trim()
  .min(1)
  .max(4096)
  .regex(/^[\x21-\x7e]+$/)

const destinationSchema = z.object({
  /** With the version path in `openai-compatible`; the root of the server in the others. */
  endpoint: endpointInputSchema,
  needsCredential: z.boolean(),
  credential: credentialInputSchema.optional(),
})

export const createConnectionSchema = destinationSchema.extend({
  name: connectionNameSchema,
  adapterId: z.enum(MANAGED_ADAPTER_IDS),
})
export type CreateConnection = z.infer<typeof createConnectionSchema>

/** Another endpoint. Its credential is typed again: the stored one was given for the old address. */
export const createConnectionRevisionSchema = destinationSchema.extend({
  /** The revision on the screen: refused if someone else changed the connection meanwhile. */
  basedOn: uuidSchema,
})
export type CreateConnectionRevision = z.infer<typeof createConnectionRevisionSchema>

export const updateConnectionSchema = z.object({
  name: connectionNameSchema.optional(),
  enabled: z.boolean().optional(),
})
export type UpdateConnection = z.infer<typeof updateConnectionSchema>

export const setConnectionCredentialSchema = z.object({
  /** The credential is for this address, and not for one the connection got meanwhile. */
  revisionId: uuidSchema,
  credential: credentialInputSchema,
})
export type SetConnectionCredential = z.infer<typeof setConnectionCredentialSchema>

/** Also names the environment's connections, whose ids are not UUIDs. */
export const connectionParamsSchema = z.object({ id: pipelineRefSchema })

/** Worker → API, with the grant of its dispatch. */
export const sessionConnectionsRequestSchema = z.object({ grant: z.string().min(1).max(200) })
export type SessionConnectionsRequest = z.infer<typeof sessionConnectionsRequestSchema>

/**
 * API → worker only. The one contract that has a credential: never part of another schema, never
 * logged, never sent to a browser.
 */
export const sessionConnectionsSchema = z.object({
  connections: z.array(
    z.object({
      revisionId: uuidSchema,
      adapterId: pipelineRefSchema,
      endpoint: z.url(),
      credential: z.string().nullable(),
    })
  ),
})
export type SessionConnections = z.infer<typeof sessionConnectionsSchema>

/** FNV-1a. Tells addresses apart; it protects nothing. */
function shortHash(text: string): string {
  let hash = 0xcbf29ce484222325n
  for (const byte of new TextEncoder().encode(text)) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n)
  }
  return hash.toString(16).padStart(16, '0')
}

/** What the installation's own services do, by the program that runs them: its name alone says little. */
export const INSTALLATION_SERVICES = {
  [LOCAL_LLM_PROVIDER]: { name: 'Modelos deste servidor', program: 'Ollama' },
  speaches: { name: 'Voz deste servidor', program: 'Speaches' },
} as const

export interface ServiceEnvironment {
  ollamaUrl: string
  speachesUrl: string
  hosted: HostedLlm | undefined
}

/**
 * The connections whoever deploys set by environment variables. The API and the worker each build
 * them from their own. The revision comes from the address, so that a pipeline saved with one
 * address is refused after it changes, or by a worker that has another.
 */
export function environmentConnections({
  ollamaUrl,
  speachesUrl,
  hosted,
}: ServiceEnvironment): PipelineConnection[] {
  const connection = (
    id: string,
    name: string,
    adapterId: string,
    address: string,
    isExternal = false
  ): PipelineConnection => {
    const { origin, pathname } = new URL(address)
    const endpoint = origin + pathname.replace(/\/+$/, '')
    return {
      id,
      revisionId: `${id}-${shortHash(endpoint)}`,
      name,
      source: 'environment',
      adapterId,
      // The address in the environment is of an LLM, whatever else its service does.
      stages: isExternal ? ['llm'] : stagesOfConnection(adapterId, false),
      endpoint,
      location: isExternal ? 'external' : 'installation',
      credential: isExternal ? 'set' : 'not_needed',
      enabled: true,
      reachability: 'not_verified',
      checkedAt: null,
    }
  }
  return [
    connection('env-speaches', INSTALLATION_SERVICES.speaches.name, 'speaches', speachesUrl),
    connection('env-ollama', INSTALLATION_SERVICES.ollama.name, LOCAL_LLM_PROVIDER, ollamaUrl),
    ...(hosted
      ? [
          connection(
            'env-hosted-llm',
            new URL(hosted.baseUrl).host,
            'openai-compatible',
            hosted.baseUrl,
            true
          ),
        ]
      : []),
  ]
}
