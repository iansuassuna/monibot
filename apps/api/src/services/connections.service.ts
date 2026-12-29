import {
  connectionCredentials,
  connectionRevisions,
  connections,
  type DbExecutor,
  getDb,
  pipelines,
  pipelineVersions,
  type TutoringSessionRow,
} from '@monibot/db'
import { createLogger } from '@monibot/logger'
import {
  checkEndpoint,
  createPinnedConnect,
  createPinnedFetch,
  EndpointRefusedError,
} from '@monibot/outbound'
import {
  type Connection,
  type ConnectionList,
  type ConnectionProblem,
  type CreateConnection,
  type CreateConnectionRevision,
  environmentConnections,
  isOpenRouter,
  LOCAL_LLM_PROVIDER,
  type ModelProvider,
  type SessionConnections,
  type SetConnectionCredential,
  stagesOfConnection,
  storedPipelineConfigSchema,
  type UpdateConnection,
  workerConnectionsOf,
} from '@monibot/types'
import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import { credentialVault, env, hostedLlm, sessionGrants, trustedEndpoints } from '../env'
import { type ProbeResult, probeConnection } from '../lib/connection-probe'
import type { CredentialVault } from '../lib/credential-vault'
import { HttpError, notFound, upstreamUnavailable } from '../lib/http-error'
import { listProviders } from '../lib/openrouter'
import type { StageService } from '../lib/stage-check'

const logger = createLogger('ConnectionsService')

const pinnedFetch = createPinnedFetch({ trusted: trustedEndpoints })
const connect = createPinnedConnect({ trusted: trustedEndpoints })

export const ENVIRONMENT = environmentConnections({
  ollamaUrl: env.OLLAMA_BASE_URL,
  speachesUrl: env.SPEACHES_BASE_URL,
  hosted: hostedLlm,
})

/** What this API embeds a question with, in the terms of a pipeline. */
export const EMBEDDINGS = embeddingsOf(ENVIRONMENT)

function embeddingsOf(environment: typeof ENVIRONMENT) {
  const connection = environment.find(({ stages }) => stages.includes('embeddings'))
  if (!connection) throw new Error('The environment has no connection for embeddings')
  const { adapterId, revisionId: connectionRevisionId } = connection
  return { adapterId, connectionRevisionId, model: env.OLLAMA_EMBED_MODEL }
}

/** Reading the screen again does not ask the services again; the test button does. */
const ENVIRONMENT_PROBE_TTL_MS = 60_000
/** A service that failed is asked again sooner: until then, no session can use it. */
const FAILED_PROBE_TTL_MS = 5000
const ENVIRONMENT_PROBE_TIMEOUT_MS = 3000
/** Between two tests of one connection. */
const TEST_INTERVAL_MS = 3000

interface EnvironmentProbe {
  at: number
  expiresAt: number
  result: Promise<ProbeResult>
}
const environmentProbes = new Map<string, EnvironmentProbe>()
const lastTests = new Map<string, number>()

async function describeEnvironment(
  connection: (typeof ENVIRONMENT)[number],
  isTest = false
): Promise<Connection> {
  let probe = environmentProbes.get(connection.id)
  if (!probe || isTest || Date.now() > probe.expiresAt) {
    probe = {
      at: Date.now(),
      expiresAt: Date.now() + ENVIRONMENT_PROBE_TTL_MS,
      result: probeConnection({
        adapterId: connection.adapterId,
        endpoint: connection.endpoint,
        credential: connection.id === 'env-hosted-llm' ? hostedLlm?.apiKey : undefined,
        // Set by whoever deploys, as every other service in the environment.
        fetch: (input, init) => fetch(input, init),
        connect,
        timeoutMs: ENVIRONMENT_PROBE_TIMEOUT_MS,
      }),
    }
    environmentProbes.set(connection.id, probe)
  }
  const { models, ...result } = await probe.result
  if (result.reachability === 'unreachable') {
    probe.expiresAt = Math.min(probe.expiresAt, probe.at + FAILED_PROBE_TTL_MS)
  }
  return {
    ...connection,
    ...result,
    checkedAt: new Date(probe.at).toISOString(),
    revision: null,
    models: withRevision(models, connection.revisionId),
  }
}

const withRevision = (models: ProbeResult['models'], connectionRevisionId: string) =>
  models.map((model) => ({ ...model, connectionRevisionId }))

/** Every managed revision, the newest of each connection first. Never reads a credential. */
async function readRevisions(executor: DbExecutor = getDb()) {
  return executor
    .select({
      connection: connections,
      revision: connectionRevisions,
      hasCredential: sql<boolean>`${connectionCredentials.revisionId} is not null`,
    })
    .from(connections)
    .innerJoin(connectionRevisions, eq(connectionRevisions.connectionId, connections.id))
    .leftJoin(connectionCredentials, eq(connectionCredentials.revisionId, connectionRevisions.id))
    .orderBy(connections.name, connections.id, desc(connectionRevisions.revision))
}

function describeManaged({
  connection,
  revision,
  hasCredential,
}: Awaited<ReturnType<typeof readRevisions>>[number]): Connection {
  return {
    id: connection.id,
    revisionId: revision.id,
    revision: revision.revision,
    name: connection.name,
    source: 'managed',
    adapterId: revision.adapterId,
    stages: stagesOfConnection(revision.adapterId, true),
    endpoint: revision.endpoint,
    // Trust may have been withdrawn since: what is no longer trusted is no longer "here".
    location: trustedEndpoints.has(new URL(revision.endpoint).origin) ? 'installation' : 'external',
    credential: revision.needsCredential ? (hasCredential ? 'set' : 'missing') : 'not_needed',
    enabled: connection.enabled,
    reachability: revision.reachability,
    checkedAt: revision.checkedAt?.toISOString() ?? null,
    problem: revision.problem,
    credentialProved: revision.credentialProved,
    models: withRevision(revision.models, revision.id),
    voices: revision.voices,
  }
}

/** Where a revision leads, as v1 named it: `ollama` for the installation's own, or the host. */
export async function providerOfRevision(revisionId: string): Promise<string> {
  const own = ENVIRONMENT.find((connection) => connection.revisionId === revisionId)
  if (own?.id === 'env-ollama') return LOCAL_LLM_PROVIDER
  const endpoint =
    own?.endpoint ??
    (await readRevisions()).find(({ revision }) => revision.id === revisionId)?.revision.endpoint
  if (!endpoint) throw unavailable('connection_unknown')
  return new URL(endpoint).host
}

/** Every revision a saved pipeline may name, the old ones included. */
export async function listConnectionRevisions(): Promise<Connection[]> {
  const [environment, managed] = await Promise.all([
    Promise.all(ENVIRONMENT.map((connection) => describeEnvironment(connection))),
    readRevisions(),
  ])
  return [...environment, ...managed.map(describeManaged)]
}

/** The newest revision of each connection, from a list that has the newest first. */
export function currentRevisions(revisions: readonly Connection[]): Connection[] {
  const current = new Map<string, Connection>()
  for (const connection of revisions) {
    if (!current.has(connection.id)) current.set(connection.id, connection)
  }
  return [...current.values()]
}

/** Which published pipelines stop being usable without each connection, whatever its revision. */
async function usageOf(revisions: readonly Connection[]): Promise<ConnectionList['usage']> {
  const published = await getDb()
    .select({ name: pipelineVersions.name, config: pipelineVersions.config })
    .from(pipelines)
    .innerJoin(pipelineVersions, eq(pipelines.publishedVersionId, pipelineVersions.id))
    .where(isNull(pipelines.archivedAt))
    .orderBy(pipelineVersions.name)
  const connectionOf = new Map(revisions.map(({ id, revisionId }) => [revisionId, id]))
  const usage: ConnectionList['usage'] = {}
  for (const { name, config } of published) {
    if (config.schemaVersion !== 2) continue
    const named = [...workerConnectionsOf(config), config.retrieval.embeddings.connectionRevisionId]
    for (const id of new Set(named.map((revisionId) => connectionOf.get(revisionId)))) {
      if (id) usage[id] = [...(usage[id] ?? []), name]
    }
  }
  return usage
}

/** Each connection as it is now. */
export async function listConnections(): Promise<ConnectionList> {
  const revisions = await listConnectionRevisions()
  return {
    connections: currentRevisions(revisions),
    canAdd: credentialVault !== undefined,
    usage: await usageOf(revisions),
  }
}

async function getConnection(id: string): Promise<Connection> {
  const connection = (await readRevisions()).find((row) => row.connection.id === id)
  if (!connection) throw notFound('Connection')
  return describeManaged(connection)
}

function requireVault(): CredentialVault {
  if (credentialVault) return credentialVault
  throw new HttpError(
    409,
    'CONNECTIONS_DISABLED',
    'CONNECTIONS_KEYS is not set, so credentials cannot be stored'
  )
}

function assertEndpointAllowed(endpoint: string): string {
  try {
    return checkEndpoint(endpoint, trustedEndpoints).url.href.replace(/\/+$/, '')
  } catch (error) {
    if (!(error instanceof EndpointRefusedError)) throw error
    throw new HttpError(422, 'VALIDATION_ERROR', 'This endpoint is not allowed', {
      field: 'endpoint',
      reason: error.reason,
    })
  }
}

async function addRevision(
  tx: DbExecutor,
  values: { connectionId: string; revision: number; adapterId: string },
  { endpoint, needsCredential, credential }: Omit<CreateConnectionRevision, 'basedOn'>,
  vault: CredentialVault
): Promise<void> {
  const [row] = await tx
    .insert(connectionRevisions)
    .values({ ...values, endpoint, needsCredential })
    .returning({ id: connectionRevisions.id })
  if (!row) throw new Error('Insert into connection_revisions returned no row')
  if (needsCredential && credential) {
    await tx
      .insert(connectionCredentials)
      .values({ revisionId: row.id, sealed: vault.seal(credential, row.id) })
  }
}

export async function createConnection({
  name,
  adapterId,
  ...destination
}: CreateConnection): Promise<Connection> {
  const vault = requireVault()
  const endpoint = assertEndpointAllowed(destination.endpoint)
  const id = await getDb().transaction(async (tx) => {
    const [row] = await tx.insert(connections).values({ name }).returning({ id: connections.id })
    if (!row) throw new Error('Insert into connections returned no row')
    const first = { connectionId: row.id, revision: 1, adapterId }
    await addRevision(tx, first, { ...destination, endpoint }, vault)
    return row.id
  })
  logger.info('Connection added', { connectionId: id, adapterId })
  return getConnection(id)
}

/** The newest revision of a connection, which nobody else can change until the transaction ends. */
async function lockCurrentRevision(tx: DbExecutor, connectionId: string, expected: string) {
  const [locked] = await tx
    .select({ id: connections.id })
    .from(connections)
    .where(eq(connections.id, connectionId))
    .for('update')
  if (!locked) throw notFound('Connection')
  const [current] = await tx
    .select()
    .from(connectionRevisions)
    .where(eq(connectionRevisions.connectionId, connectionId))
    .orderBy(desc(connectionRevisions.revision))
    .limit(1)
  if (current?.id !== expected) {
    throw new HttpError(409, 'CONFLICT', 'The connection was changed by someone else')
  }
  return current
}

/** Points a connection somewhere else. Pipelines keep the revision they were saved with. */
export async function reviseConnection(
  id: string,
  { basedOn, ...destination }: CreateConnectionRevision
): Promise<Connection> {
  const vault = requireVault()
  const endpoint = assertEndpointAllowed(destination.endpoint)
  await getDb().transaction(async (tx) => {
    const { adapterId, revision } = await lockCurrentRevision(tx, id, basedOn)
    const next = { connectionId: id, revision: revision + 1, adapterId }
    await addRevision(tx, next, { ...destination, endpoint }, vault)
  })
  logger.info('Connection revised', { connectionId: id })
  return getConnection(id)
}

const UNTESTED = {
  reachability: 'not_verified',
  checkedAt: null,
  problem: null,
  credentialProved: null,
} as const

/** Replaces the credential of the current revision. Pipelines are not affected: the address stays. */
export async function setCredential(
  id: string,
  { revisionId, credential }: SetConnectionCredential
): Promise<Connection> {
  const sealed = requireVault().seal(credential, revisionId)
  await getDb().transaction(async (tx) => {
    const { needsCredential } = await lockCurrentRevision(tx, id, revisionId)
    if (!needsCredential) {
      throw new HttpError(409, 'CONFLICT', 'This connection does not use a credential')
    }
    await tx
      .insert(connectionCredentials)
      .values({ revisionId, sealed })
      .onConflictDoUpdate({
        target: connectionCredentials.revisionId,
        set: { sealed, updatedAt: new Date() },
      })
    await tx.update(connectionRevisions).set(UNTESTED).where(eq(connectionRevisions.id, revisionId))
  })
  logger.info('Connection credential replaced', { connectionId: id })
  return getConnection(id)
}

export async function updateConnection(id: string, changes: UpdateConnection): Promise<Connection> {
  const [row] = await getDb()
    .update(connections)
    .set({ ...changes, updatedAt: new Date() })
    .where(eq(connections.id, id))
    .returning({ id: connections.id })
  if (!row) throw notFound('Connection')
  logger.info('Connection updated', { connectionId: id, enabled: changes.enabled })
  return getConnection(id)
}

/** The stored credential of a revision. For the test and for the worker's grant, and nothing else. */
async function openCredential(revisionId: string): Promise<{ credential: string; sealed: string }> {
  const [row] = await getDb()
    .select({ sealed: connectionCredentials.sealed })
    .from(connectionCredentials)
    .where(eq(connectionCredentials.revisionId, revisionId))
  if (!row) throw new Error('The connection has no credential')
  return { credential: requireVault().open(row.sealed, revisionId), sealed: row.sealed }
}

/**
 * A service as this API reaches it, credential included, for the test of a pipeline. The result
 * stays in this process: it is never logged nor sent to a browser.
 */
export async function openService(
  revisionId: string
): Promise<StageService | { problem: ConnectionProblem }> {
  const own = ENVIRONMENT.find((connection) => connection.revisionId === revisionId)
  if (own) {
    return {
      adapterId: own.adapterId,
      endpoint: own.endpoint,
      credential: own.id === 'env-hosted-llm' ? hostedLlm?.apiKey : undefined,
      // Set by whoever deploys, as every other service in the environment.
      fetch: (input, init) => fetch(input, init),
      connect,
    }
  }
  const connection = (await readRevisions())
    .map(describeManaged)
    .find((known) => known.revisionId === revisionId)
  if (!connection) throw notFound('Connection')
  if (connection.credential === 'missing') return { problem: 'credential_missing' }
  const { adapterId, endpoint } = connection
  if (connection.credential !== 'set') {
    return { adapterId, endpoint, credential: undefined, fetch: pinnedFetch, connect }
  }
  try {
    const { credential } = await openCredential(revisionId)
    return { adapterId, endpoint, credential, fetch: pinnedFetch, connect }
  } catch (error) {
    logger.error('Could not open a connection credential', { revisionId, error })
    return { problem: 'credential_unreadable' }
  }
}

/** Who can run a model of a connection to OpenRouter. The list is public: no key is opened. */
export async function listModelProviders(
  revisionId: string,
  model: string
): Promise<ModelProvider[]> {
  const known = [...ENVIRONMENT, ...(await readRevisions()).map(describeManaged)]
  const endpoint = known.find((connection) => connection.revisionId === revisionId)?.endpoint
  if (!endpoint || !isOpenRouter(endpoint)) throw notFound('Provider list')
  let providers: ModelProvider[] | undefined
  try {
    providers = await listProviders({ endpoint, fetch: pinnedFetch }, model)
  } catch (error) {
    logger.warn('Could not list who runs a model', { revisionId, error })
    throw upstreamUnavailable('OpenRouter', error)
  }
  if (!providers) throw notFound('Model')
  return providers
}

async function probeManaged(connection: Connection): Promise<ProbeResult & { sealed?: string }> {
  const failed = (problem: 'credential_missing' | 'credential_unreadable'): ProbeResult => ({
    reachability: 'not_verified',
    problem,
    credentialProved: false,
    models: [],
    voices: null,
  })
  if (connection.credential === 'missing') return failed('credential_missing')
  let opened: { credential: string; sealed: string } | undefined
  if (connection.credential === 'set') {
    try {
      opened = await openCredential(connection.revisionId)
    } catch (error) {
      logger.error('Could not open a connection credential', { connectionId: connection.id, error })
      return failed('credential_unreadable')
    }
  }
  const result = await probeConnection({
    adapterId: connection.adapterId,
    endpoint: connection.endpoint,
    credential: opened?.credential,
    fetch: pinnedFetch,
    connect,
  })
  return { ...result, sealed: opened?.sealed }
}

/** Tests a connection from the API. The worker may be on another network, and is not asked. */
export async function testConnection(id: string): Promise<Connection> {
  const environment = ENVIRONMENT.find((connection) => connection.id === id)
  const connection = environment ?? (await getConnection(id))
  const now = Date.now()
  if (now - (lastTests.get(id) ?? 0) < TEST_INTERVAL_MS) {
    throw new HttpError(429, 'TOO_MANY_REQUESTS', 'This connection was tested a moment ago')
  }
  lastTests.set(id, now)
  if (environment) return describeEnvironment(environment, true)

  const { sealed, ...result } = await probeManaged(await getConnection(id))
  const revisionId = connection.revisionId
  await getDb()
    .update(connectionRevisions)
    .set({ ...result, checkedAt: new Date(now) })
    .where(
      and(
        eq(connectionRevisions.id, revisionId),
        // A credential replaced during the test was not the one tested.
        sealed === undefined
          ? undefined
          : sql`exists (select 1 from ${connectionCredentials} where ${connectionCredentials.revisionId} = ${revisionId} and ${connectionCredentials.sealed} = ${sealed})`
      )
    )
  return getConnection(id)
}

const unavailable = (reason: string) =>
  new HttpError(409, 'PIPELINE_UNAVAILABLE', 'A connection of this session cannot be used', {
    reason,
  })

/**
 * What the worker needs to reach the services of one session, credentials included. Which ones
 * comes from the session's own copy of the pipeline and never from the request: there is no way to
 * ask for a connection by its id. The environment's connections are left out, since the worker has
 * its own.
 */
export async function openSessionConnections(
  session: Pick<TutoringSessionRow, 'id' | 'status' | 'pipeline'>,
  grant: string
): Promise<SessionConnections> {
  if (!sessionGrants?.verify(grant, session.id, Date.now())) {
    throw new HttpError(403, 'FORBIDDEN', 'The grant is not valid for this session')
  }
  if (session.status === 'ended') throw new HttpError(409, 'CONFLICT', 'Tutoring session has ended')
  if (!session.pipeline) return { connections: [] }
  const config = storedPipelineConfigSchema.parse(session.pipeline.config)
  if (config.schemaVersion !== 2) return { connections: [] }

  const environment = new Set(ENVIRONMENT.map(({ revisionId }) => revisionId))
  const wanted = workerConnectionsOf(config).filter((id) => !environment.has(id))
  if (wanted.length === 0) return { connections: [] }
  const managed = new Map(
    (await readRevisions()).map(describeManaged).map((known) => [known.revisionId, known])
  )
  const opened = await Promise.all(
    wanted.map(async (revisionId) => {
      const connection = managed.get(revisionId)
      if (!connection) throw unavailable('connection_unknown')
      if (!connection.enabled) throw unavailable('connection_disabled')
      if (connection.credential === 'missing') throw unavailable('credential_missing')
      const { adapterId, endpoint } = connection
      const credential =
        connection.credential === 'set' ? (await openCredential(revisionId)).credential : null
      return { revisionId, adapterId, endpoint, credential }
    })
  )
  logger.info('Connections handed to the worker', { sessionId: session.id, count: opened.length })
  return { connections: opened }
}
