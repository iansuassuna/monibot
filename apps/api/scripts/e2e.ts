/**
 * End-to-end check of the running API against a real Postgres and Synapse (every session gets its
 * own Matrix call room).
 *
 * Usage: bun --env-file=../../.env scripts/e2e.ts
 * Env: API_BASE_URL (default http://localhost:$API_PORT), AGENT_SECRET, MATRIX_WEBHOOK_SECRET,
 * DATABASE_URL, WEB_ORIGIN, E2E_REPORT_PATH (optional JSON report path), MATRIX_BOT_USER_ID
 * (default @monibot:localhost), MATRIX_AS_TOKEN and MATRIX_HOMESERVER_URL (default
 * http://127.0.0.1:8008), LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET and LIVEKIT_AGENT_NAME
 * (default monibot), and AUTH_SIGN_UP_CODE when the API requires an invitation code.
 *
 * The connection checks need the API to have CONNECTIONS_KEYS and to trust a provider this script
 * runs: TRUSTED_ENDPOINTS=http://127.0.0.1:4011.
 *
 * Ollama and LiveKit may be offline: the API endpoints that need them must then fail with
 * 503 UPSTREAM_UNAVAILABLE, which is asserted instead of the happy path. The call checks do need
 * LiveKit, and Synapse must reach this API.
 */
import { isDeepStrictEqual } from 'node:util'
import { SIGN_UP_CODE_HEADER, SIGN_UP_CODE_INVALID } from '@monibot/auth/client'
import {
  connectionCredentials,
  connectionRevisions,
  connections,
  createDb,
  interactionLogs,
  pipelines,
  pipelineVersions,
  sessionParticipants,
  tutoringSessions,
  users,
} from '@monibot/db'
import { createLogger } from '@monibot/logger'
import {
  agentDispatchMetadataSchema,
  type PipelineConfigV2,
  type PipelineVersion,
  pipelineConfigSchema,
  pipelineConfigV2Schema,
  type SessionEvent,
  type SessionEventType,
  sessionEventSchemas,
} from '@monibot/types'
import { eq, inArray, sql } from 'drizzle-orm'
import { AccessToken, AgentDispatchClient } from 'livekit-server-sdk'
import { callAccountUserId } from '../src/lib/matrix-rtc'

const logger = createLogger('ApiE2E')

const required = (name: string) => {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is required`)
  return value
}

const baseUrl = process.env.API_BASE_URL ?? `http://localhost:${process.env.API_PORT ?? 3001}`
const agentSecret = required('AGENT_SECRET')
const matrixSecret = required('MATRIX_WEBHOOK_SECRET')
const homeserverUrl = process.env.MATRIX_HOMESERVER_URL ?? 'http://127.0.0.1:8008'
const botUserId = process.env.MATRIX_BOT_USER_ID ?? '@monibot:localhost'
const webOrigin = required('WEB_ORIGIN')
const signUpCode = process.env.AUTH_SIGN_UP_CODE || undefined
const db = createDb(required('DATABASE_URL'), { max: 1 })

interface CheckResult {
  name: string
  ok: boolean
  status?: number
  durationMs: number
  error?: string
}

const results: CheckResult[] = []

async function check(name: string, run: () => Promise<number | undefined>) {
  const start = performance.now()
  try {
    const status = await run()
    results.push({ name, ok: true, status, durationMs: Math.round(performance.now() - start) })
    logger.info(`PASS ${name}`, { status })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    results.push({
      name,
      ok: false,
      durationMs: Math.round(performance.now() - start),
      error: message,
    })
    logger.error(`FAIL ${name}`, { error: message })
  }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

interface CallOptions {
  method?: string
  body?: unknown
  cookie?: string
  headers?: Record<string, string>
}

async function call(path: string, options: CallOptions = {}) {
  const headers: Record<string, string> = { origin: webOrigin, ...options.headers }
  if (options.body !== undefined) headers['content-type'] = 'application/json'
  if (options.cookie) headers.cookie = options.cookie
  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? (options.body === undefined ? 'GET' : 'POST'),
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const text = await response.text()
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    json = undefined
  }
  return { response, status: response.status, json, text }
}

function expectEnvelopeError(json: unknown, code: string) {
  const body = json as { success?: unknown; error?: { code?: unknown; message?: unknown } }
  assert(body?.success === false, `expected success=false, got ${JSON.stringify(json)}`)
  assert(body.error?.code === code, `expected code ${code}, got ${String(body.error?.code)}`)
  assert(typeof body.error.message === 'string', 'error.message must be a string')
}

function dataOf<T>(json: unknown): T {
  const body = json as { success?: unknown; data?: T }
  assert(body?.success === true, `expected success=true, got ${JSON.stringify(json)}`)
  return body.data as T
}

async function signUp(role: 'student' | 'researcher') {
  const email = `e2e-${role}-${crypto.randomUUID()}@monibot.test`
  const { response, status, text } = await call('/api/auth/sign-up/email', {
    body: { email, password: 'e2e-password-123', name: `E2E ${role}` },
    headers: signUpCode ? { [SIGN_UP_CODE_HEADER]: signUpCode } : {},
  })
  assert(status === 200, `sign-up returned ${status}: ${text}`)
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ')
  assert(cookie, 'sign-up did not set a session cookie')
  if (role === 'researcher') {
    await db.update(users).set({ role: 'researcher' }).where(eq(users.email, email))
  }
  return cookie
}

let researcher = ''
let student = ''
let ragSessionId = ''
let audioOnlySessionId = ''
let matrixRoomId = ''
let legacySessionId = ''
let olderCallToken = ''

await check('health responds with the success envelope', async () => {
  const { status, json } = await call('/api/health')
  assert(status === 200, `status ${status}`)
  assert(dataOf<{ status: string }>(json).status === 'ok', 'status field')
  return status
})

await check('unknown route returns 404 NOT_FOUND envelope', async () => {
  const { status, json } = await call('/api/does-not-exist')
  assert(status === 404, `status ${status}`)
  expectEnvelopeError(json, 'NOT_FOUND')
  return status
})

await check('protected route without a session returns 401 UNAUTHORIZED', async () => {
  const { status, json } = await call('/api/sessions')
  assert(status === 401, `status ${status}`)
  expectEnvelopeError(json, 'UNAUTHORIZED')
  return status
})

if (signUpCode) {
  await check('sign-up without the invitation code is refused (403)', async () => {
    const { status, json } = await call('/api/auth/sign-up/email', {
      body: {
        email: `e2e-uninvited-${crypto.randomUUID()}@monibot.test`,
        password: 'e2e-password-123',
        name: 'E2E uninvited',
      },
      headers: { [SIGN_UP_CODE_HEADER]: 'not-the-invitation-code' },
    })
    assert(status === 403, `status ${status}`)
    assert((json as { code?: unknown })?.code === SIGN_UP_CODE_INVALID, 'error code')
    return status
  })
}

await check('Better Auth sign-up issues sessions for a student and a researcher', async () => {
  student = await signUp('student')
  researcher = await signUp('researcher')
  return 200
})

await check('student cannot create a session (403 FORBIDDEN)', async () => {
  const { status, json } = await call('/api/sessions', { cookie: student, body: { title: 'x' } })
  assert(status === 403, `status ${status}`)
  expectEnvelopeError(json, 'FORBIDDEN')
  return status
})

await check('invalid session payload returns 400 VALIDATION_ERROR with details', async () => {
  const { status, json } = await call('/api/sessions', {
    cookie: researcher,
    body: { title: '', ragEnabled: 'yes' },
  })
  assert(status === 400, `status ${status}`)
  expectEnvelopeError(json, 'VALIDATION_ERROR')
  assert(Array.isArray((json as { error: { details?: unknown } }).error.details), 'details array')
  return status
})

await check('researcher creates sessions with explicit experimental flags', async () => {
  const rag = await call('/api/sessions', {
    cookie: researcher,
    body: { title: 'E2E RAG + avatar' },
  })
  assert(rag.status === 201, `status ${rag.status}: ${rag.text}`)
  const ragSession = dataOf<{
    id: string
    ragEnabled: boolean
    avatarEnabled: boolean
    status: string
    matrixRoomId: string
    callClient: string
  }>(rag.json)
  assert(ragSession.ragEnabled && ragSession.avatarEnabled, 'defaults must be true/true')
  assert(ragSession.status === 'scheduled', 'new session must be scheduled')
  assert(ragSession.callClient === 'element_call', 'sessions are recorded as Element Call')
  assert(ragSession.matrixRoomId.startsWith('!'), 'every session has a Matrix call room')
  ragSessionId = ragSession.id
  matrixRoomId = ragSession.matrixRoomId

  const audio = await call('/api/sessions', {
    cookie: researcher,
    body: {
      title: 'E2E LLM only, audio only',
      ragEnabled: false,
      avatarEnabled: false,
    },
  })
  assert(audio.status === 201, `status ${audio.status}`)
  const audioSession = dataOf<{ id: string; ragEnabled: boolean; avatarEnabled: boolean }>(
    audio.json
  )
  assert(!audioSession.ragEnabled && !audioSession.avatarEnabled, 'flags must persist as false')
  audioOnlySessionId = audioSession.id
  return audio.status
})

let defaultPipeline: PipelineVersion | undefined
let pipelineSessionId = ''

/** Rooms the bot is in: every session created adds one. */
async function botRooms() {
  const url = new URL('/_matrix/client/v3/joined_rooms', homeserverUrl)
  url.searchParams.set('user_id', botUserId)
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${required('MATRIX_AS_TOKEN')}` },
  })
  assert(response.status === 200, `joined_rooms status ${response.status}`)
  return ((await response.json()) as { joined_rooms: string[] }).joined_rooms.length
}

await check('students cannot see the pipelines (403)', async () => {
  const { status, json } = await call('/api/pipelines', { cookie: student })
  assert(status === 403, `status ${status}`)
  expectEnvelopeError(json, 'FORBIDDEN')
  return status
})

await check('the pipelines have one default and keep their versions between requests', async () => {
  const answers = await Promise.all(
    [1, 2, 3].map(() => call('/api/pipelines', { cookie: researcher }))
  )
  const lists = answers.map(({ json }) => dataOf<PipelineVersion[]>(json))
  const [first = []] = lists
  assert(first.filter(({ isDefault }) => isDefault).length === 1, 'exactly one default')
  assert(first[0]?.isDefault, 'the default does not come first')
  assert(
    lists.every((list) => isDeepStrictEqual(list, first)),
    'the first requests recorded different versions'
  )
  const text = answers[0]?.text ?? ''
  assert(!/https?:|key|secret/i.test(text), 'an address or a credential was listed')
  defaultPipeline = first.find(({ isDefault }) => isDefault)
  return answers[0]?.status
})

await check('a pipeline that cannot run is refused before any call room exists', async () => {
  const before = await botRooms()
  const create = (body: object) =>
    call('/api/sessions', { cookie: researcher, body: { title: 'E2E sem sala', ...body } })
  const unknown = await create({ pipelineVersionId: crypto.randomUUID() })
  assert(unknown.status === 409, `unknown version: ${unknown.status}`)
  expectEnvelopeError(unknown.json, 'PIPELINE_UNAVAILABLE')
  const both = await create({ pipelineVersionId: defaultPipeline?.id, llmModel: 'outro' })
  assert(both.status === 400, `version and model together: ${both.status}`)
  expectEnvelopeError(both.json, 'VALIDATION_ERROR')
  if (defaultPipeline?.availability !== 'available') {
    const down = await create({ pipelineVersionId: defaultPipeline?.id })
    assert(down.status === 409, `unavailable version: ${down.status}`)
    expectEnvelopeError(down.json, 'PIPELINE_UNAVAILABLE')
  }
  assert((await botRooms()) === before, 'a refused session left a call room')
  return unknown.status
})

/**
 * A provider that knows one key. The API must trust it: `TRUSTED_ENDPOINTS=http://127.0.0.1:4011`,
 * with `CONNECTIONS_KEYS` set. Without them, the checks assert that nothing can be added.
 */
const PROVIDER = 'http://127.0.0.1:4011'
const PROVIDER_KEY = `sk-e2e-${crypto.randomUUID()}`
const receivedKeys: (string | null)[] = []
const receivedQuestions: unknown[] = []
const createdConnectionIds: string[] = []
Bun.serve({
  port: 4011,
  hostname: '127.0.0.1',
  async fetch(request) {
    receivedKeys.push(request.headers.get('authorization'))
    const isKnown = request.headers.get('authorization') === `Bearer ${PROVIDER_KEY}`
    if (isKnown && request.url.endsWith('/chat/completions')) {
      receivedQuestions.push(await request.json())
      return Response.json({ choices: [{ message: { content: 'E2E resposta' } }] })
    }
    return isKnown
      ? Response.json({ data: [{ id: 'e2e-model' }] })
      : Response.json({ error: request.headers.get('authorization') }, { status: 401 })
  },
})

interface E2EConnection {
  id: string
  revisionId: string
  revision: number | null
  source: string
  endpoint: string
  credential: string
  enabled: boolean
  reachability: string
  problem: string | null
  credentialProved: boolean | null
  models: { model: string }[]
}
const NEW_CONNECTION = {
  name: 'E2E conexão',
  adapterId: 'openai-compatible',
  endpoint: `${PROVIDER}/v1/`,
  needsCredential: true,
  credential: PROVIDER_KEY,
}
const listConnections = async () =>
  dataOf<{ connections: E2EConnection[]; canAdd: boolean }>(
    (await call('/api/connections', { cookie: researcher })).json
  )
const { canAdd: canAddConnections } = await listConnections()
/** Between two tests of one connection, which the API spaces out. */
const TEST_INTERVAL_MS = 3100

await check('only researchers reach the connections (403, 401)', async () => {
  const id = crypto.randomUUID()
  const routes: [method: string, path: string, body?: unknown][] = [
    ['GET', '/api/connections'],
    ['POST', '/api/connections', NEW_CONNECTION],
    ['PUT', `/api/connections/${id}`, { enabled: false }],
    ['POST', `/api/connections/${id}/revisions`, { ...NEW_CONNECTION, basedOn: id }],
    ['PUT', `/api/connections/${id}/credential`, { revisionId: id, credential: 'x' }],
    ['POST', `/api/connections/${id}/test`],
  ]
  for (const [method, path, body] of routes) {
    const asStudent = await call(path, { method, body, cookie: student })
    assert(asStudent.status === 403, `${method} ${path} as a student: ${asStudent.status}`)
    const asAgent = await call(path, { method, body, headers: { 'x-agent-secret': agentSecret } })
    assert(asAgent.status === 401, `${method} ${path} as the worker: ${asAgent.status}`)
  }
  return 403
})

await check(
  'the environment only has the services of this installation, without a key',
  async () => {
    const { status, json } = await call('/api/connections', { cookie: researcher })
    const { connections } = dataOf<{ connections: (E2EConnection & { location: string })[] }>(json)
    const environment = connections.filter(({ source }) => source === 'environment')
    assert(environment.length === 2, `${environment.length} from the environment`)
    assert(
      environment.every(
        ({ location, credential }) => location === 'installation' && credential === 'not_needed'
      ),
      'one is outside, or has a key'
    )
    return status
  }
)

let connection: E2EConnection | undefined
await check('a connection keeps its key to itself', async () => {
  const added = await call('/api/connections', { cookie: researcher, body: NEW_CONNECTION })
  if (!canAddConnections) {
    assert(added.status === 409, `without CONNECTIONS_KEYS: ${added.status}`)
    expectEnvelopeError(added.json, 'CONNECTIONS_DISABLED')
    return added.status
  }
  assert(added.status === 201, `status ${added.status}: ${added.text}`)
  connection = dataOf<E2EConnection>(added.json)
  createdConnectionIds.push(connection.id)
  assert(connection.credential === 'set', `credential ${connection.credential}`)
  assert(connection.endpoint === `${PROVIDER}/v1`, `endpoint ${connection.endpoint}`)
  const list = await call('/api/connections', { cookie: researcher })
  assert(!added.text.includes(PROVIDER_KEY), 'the key came back when added')
  assert(!list.text.includes(PROVIDER_KEY), 'the key came back in the list')
  const [stored] = await db
    .select()
    .from(connectionCredentials)
    .where(eq(connectionCredentials.revisionId, connection.revisionId))
  assert(stored, 'no credential was stored')
  assert(!stored.sealed.includes(PROVIDER_KEY), 'the key is stored in plain text')
  assert(!list.text.includes(stored.sealed), 'the sealed key came back in the list')
  return added.status
})

if (canAddConnections) {
  const testOf = async (id: string) => {
    const { status, json, text } = await call(`/api/connections/${id}/test`, {
      method: 'POST',
      cookie: researcher,
    })
    assert(!text.includes(PROVIDER_KEY), 'the key came back in the test')
    return { status, json }
  }

  await check('the test of a connection proves its key and lists the models', async () => {
    assert(connection, 'no connection')
    const { status, json } = await testOf(connection.id)
    const tested = dataOf<E2EConnection>(json)
    assert(tested.reachability === 'reachable' && !tested.problem, `problem ${tested.problem}`)
    assert(tested.credentialProved, 'the key was not proved')
    assert(tested.models[0]?.model === 'e2e-model', 'the models were not listed')
    const again = await testOf(connection.id)
    assert(again.status === 429, `a second test at once: ${again.status}`)
    return status
  })

  await check('a replaced key has to be tested again, and a wrong one is named', async () => {
    assert(connection, 'no connection')
    const { id, revisionId } = connection
    const wrong = 'sk-e2e-errada'
    const replaced = await call(`/api/connections/${id}/credential`, {
      method: 'PUT',
      cookie: researcher,
      body: { revisionId, credential: wrong },
    })
    const after = dataOf<E2EConnection>(replaced.json)
    assert(after.revisionId === revisionId, 'another key made another revision')
    assert(after.reachability === 'not_verified', `still ${after.reachability}`)
    await Bun.sleep(TEST_INTERVAL_MS)
    const { status, json } = await testOf(id)
    const tested = dataOf<E2EConnection>(json)
    assert(tested.problem === 'unauthorized', `problem ${tested.problem}`)
    assert(!JSON.stringify(json).includes(wrong), 'the provider’s words came back')
    return status
  })

  await check('a new address does not get the key of the old one', async () => {
    assert(connection, 'no connection')
    const { id, revisionId } = connection
    const revise = (basedOn: string) =>
      call(`/api/connections/${id}/revisions`, {
        cookie: researcher,
        body: { basedOn, endpoint: `${PROVIDER}/v2`, needsCredential: true },
      })
    const { status, json } = await revise(revisionId)
    const revised = dataOf<E2EConnection>(json)
    assert(status === 201 && revised.revision === 2, `status ${status}, ${revised.revision}`)
    assert(revised.credential === 'missing', `credential ${revised.credential}`)
    assert((await revise(revisionId)).status === 409, 'a stale edit was accepted')
    const stale = await call(`/api/connections/${id}/credential`, {
      method: 'PUT',
      cookie: researcher,
      body: { revisionId, credential: PROVIDER_KEY },
    })
    assert(stale.status === 409, `a key for the old address: ${stale.status}`)
    receivedKeys.length = 0
    await Bun.sleep(TEST_INTERVAL_MS)
    const tested = dataOf<E2EConnection>((await testOf(id)).json)
    assert(tested.problem === 'credential_missing', `problem ${tested.problem}`)
    assert(receivedKeys.length === 0, 'the service was called without its key')
    return status
  })

  await check('addresses the installation does not trust are refused (422)', async () => {
    const refusals: [endpoint: string, reason: string][] = [
      ['http://api.example.com/v1', 'https_required'],
      ['http://127.0.0.1:5432', 'https_required'],
      ['http://169.254.169.254/latest', 'https_required'],
      ['https://user:senha@api.example.com/v1', 'invalid'],
      ['https://api.example.com/v1?key=abc', 'invalid'],
    ]
    for (const [endpoint, reason] of refusals) {
      const { status, json, text } = await call('/api/connections', {
        cookie: researcher,
        body: { ...NEW_CONNECTION, endpoint },
      })
      assert(status === 422 && text.includes(reason), `${endpoint}: ${status} ${text}`)
      expectEnvelopeError(json, 'VALIDATION_ERROR')
    }
    return 422
  })

  await check('a public name that leads inside is refused when it is used', async () => {
    const { json } = await call('/api/connections', {
      cookie: researcher,
      body: { ...NEW_CONNECTION, name: 'E2E interna', endpoint: 'https://localhost:5432/v1' },
    })
    const { id } = dataOf<E2EConnection>(json)
    createdConnectionIds.push(id)
    const { status, json: tested } = await testOf(id)
    const { problem, reachability } = dataOf<E2EConnection>(tested)
    assert(problem === 'private_address', `problem ${problem}`)
    assert(reachability === 'unreachable', `reachability ${reachability}`)
    return status
  })

  await check('a refused key is not repeated in the error (400)', async () => {
    const credential = 'sk-e2e com espaço'
    const { status, text } = await call('/api/connections', {
      cookie: researcher,
      body: { ...NEW_CONNECTION, credential },
    })
    assert(status === 400, `status ${status}`)
    assert(!text.includes('sk-e2e'), 'the key came back in the error')
    return status
  })

  await check('a connection is disabled and enabled again', async () => {
    assert(connection, 'no connection')
    const set = async (enabled: boolean) =>
      dataOf<E2EConnection>(
        (
          await call(`/api/connections/${connection?.id}`, {
            method: 'PUT',
            cookie: researcher,
            body: { enabled },
          })
        ).json
      )
    assert(!(await set(false)).enabled, 'still enabled')
    assert((await set(true)).enabled, 'still disabled')
    return 200
  })
}

interface E2EPipeline {
  id: string
  name: string
  draft: PipelineConfigV2
  draftRevision: number
  draftIssues: { path: string; code: string; severity: string }[]
  published: { id: string; version: number; config: PipelineConfigV2 } | null
  hasUnpublishedChanges: boolean
  isDefault: boolean
  archived: boolean
}
const createdPipelineIds: string[] = []
const { templates } = dataOf<{ templates: { name: string; config: PipelineConfigV2 }[] }>(
  (await call('/api/pipelines/catalog', { cookie: researcher })).json
)
const baseConfig = templates[0]?.config
if (!baseConfig) throw new Error('The installation offers no pipeline')
const managed = (path: string, method: string, body?: unknown, cookie: string = researcher) =>
  call(`/api/pipelines/managed${path}`, { method, body, cookie })
const pipelineOf = (response: { json: unknown }) => dataOf<E2EPipeline>(response.json)
/** Put back at the end: this may be somebody's installation. */
const previousDefault = dataOf<E2EPipeline[]>((await managed('', 'GET')).json).find(
  ({ isDefault }) => isDefault
)

await check('only researchers manage pipelines (403)', async () => {
  const id = crypto.randomUUID()
  const routes: [method: string, path: string, body?: unknown][] = [
    ['GET', ''],
    ['POST', '', { name: 'x', config: baseConfig }],
    ['PUT', `/${id}/draft`, { name: 'x', config: baseConfig, draftRevision: 1 }],
    ['POST', `/${id}/publish`, { draftRevision: 1 }],
    ['POST', `/${id}/test`, { draftRevision: 1 }],
    ['GET', `/${id}/versions`],
    ['POST', `/${id}/restore`, { draftRevision: 1, versionId: id }],
    ['PUT', `/${id}/archived`, { archived: true }],
    ['PUT', `/${id}/default`, { isDefault: true }],
  ]
  for (const [method, path, body] of routes) {
    const { status } = await managed(path, method, body, student)
    assert(status === 403, `${method} ${path} as a student: ${status}`)
  }
  const catalog = await call('/api/pipelines/catalog', { cookie: student })
  assert(catalog.status === 403, `catalog as a student: ${catalog.status}`)
  return 403
})

await check('a configuration cannot carry a credential or an address (400)', async () => {
  for (const extra of [{ apiKey: 'sk-e2e' }, { baseUrl: 'https://api.example.com' }]) {
    const config = { ...baseConfig, llm: { ...baseConfig.llm, ...extra } }
    const { status, text } = await managed('', 'POST', { name: 'E2E', config })
    assert(status === 400, `status ${status}`)
    assert(!text.includes('sk-e2e'), 'the key came back in the error')
  }
  return 400
})

await check('a draft with problems is saved and never published', async () => {
  const config = structuredClone(baseConfig)
  config.retrieval.embeddings.model = 'e2e-outro-modelo'
  const added = pipelineOf(await managed('', 'POST', { name: 'E2E rascunho', config }))
  createdPipelineIds.push(added.id)
  assert(added.published === null && added.hasUnpublishedChanges, 'a new pipeline is a draft')
  const { status, json, text } = await managed(`/${added.id}/publish`, 'POST', {
    draftRevision: added.draftRevision,
  })
  assert(status === 422, `status ${status}`)
  expectEnvelopeError(json, 'VALIDATION_ERROR')
  assert(text.includes('embedding_model_not_indexed'), `issues ${text}`)
  const test = await managed(`/${added.id}/test`, 'POST', { draftRevision: added.draftRevision })
  assert(test.status === 422, `test of a draft with problems: ${test.status}`)
  return status
})

await check('versions never change, and restoring one reuses it', async () => {
  let pipeline = pipelineOf(await managed('', 'POST', { name: 'E2E versões', config: baseConfig }))
  const { id } = pipeline
  createdPipelineIds.push(id)
  const publish = async () => {
    const { draftRevision } = pipeline
    const response = await managed(`/${id}/publish`, 'POST', { draftRevision })
    assert(response.status === 200, `publish: ${response.status} ${response.text}`)
    pipeline = pipelineOf(response)
  }
  await publish()
  const first = pipeline.published
  assert(first?.version === 1 && !pipeline.hasUnpublishedChanges, 'the first version is 1')

  const warmer = { ...baseConfig, llm: { ...baseConfig.llm, temperature: 0.9 } }
  const edit = { name: 'E2E versões', config: warmer, draftRevision: pipeline.draftRevision }
  const saves = await Promise.all([1, 2].map(() => managed(`/${id}/draft`, 'PUT', edit)))
  const statuses = saves.map(({ status }) => status).sort()
  assert(statuses.join() === '200,409', `two saves of one draft: ${statuses}`)
  const saved = saves.find(({ status }) => status === 200)
  assert(saved, 'no save')
  pipeline = pipelineOf(saved)
  assert(pipeline.published?.id === first.id, 'saving a draft changed what sessions get')
  await publish()
  assert(pipeline.published?.version === 2, `version ${pipeline.published?.version}`)

  pipeline = pipelineOf(
    await managed(`/${id}/restore`, 'POST', {
      versionId: first.id,
      draftRevision: pipeline.draftRevision,
    })
  )
  assert(pipeline.published?.version === 2, 'restoring published by itself')
  await publish()
  assert(pipeline.published?.id === first.id, 'restoring made another version')
  const history = dataOf<{ version: number; config: PipelineConfigV2 }[]>(
    (await managed(`/${id}/versions`, 'GET')).json
  )
  assert(history.map(({ version }) => version).join() === '2,1', 'the history has both')
  assert(history[1]?.config.llm.temperature === baseConfig.llm.temperature, 'version 1 changed')

  const { usage } = dataOf<{ usage: Record<string, string[]> }>(
    (await call('/api/connections', { cookie: researcher })).json
  )
  assert(usage['env-speaches']?.includes('E2E versões'), 'the connection does not name its users')

  const other = await managed(`/${createdPipelineIds[0]}/restore`, 'POST', {
    versionId: first.id,
    draftRevision: 1,
  })
  assert(other.status === 404, `a version of another pipeline: ${other.status}`)

  assert(pipelineOf(await managed(`/${id}/archived`, 'PUT', { archived: true })).archived, 'kept')
  const { draftRevision } = pipeline
  const archived = await managed(`/${id}/publish`, 'POST', { draftRevision })
  assert(archived.status === 409, `publishing an archived one: ${archived.status}`)
  return 200
})

if (canAddConnections) {
  await check('a session is created with a published pipeline and keeps it', async () => {
    const add = async (adapterId: string, endpoint: string) => {
      const { status, json, text } = await call('/api/connections', {
        cookie: researcher,
        body: { name: `E2E ${adapterId}`, adapterId, endpoint, needsCredential: false },
      })
      assert(status === 201, `connection: ${status} ${text}`)
      const added = dataOf<E2EConnection>(json)
      createdConnectionIds.push(added.id)
      return added
    }
    const { origin, href } = new URL(NEW_CONNECTION.endpoint)
    const speech = await add('speaches', origin)
    const llm = await add('openai-compatible', href)
    const on = ({ revisionId }: E2EConnection) => ({ connectionRevisionId: revisionId })
    const config = structuredClone(baseConfig)
    Object.assign(config.stt, { adapterId: 'speaches', ...on(speech) })
    Object.assign(config.tts, { adapterId: 'speaches', ...on(speech) })
    Object.assign(config.llm, { adapterId: 'openai-compatible', ...on(llm), temperature: null })
    const added = pipelineOf(await managed('', 'POST', { name: 'E2E sessão', config }))
    createdPipelineIds.push(added.id)
    const offered = async () =>
      dataOf<{ id: string; availability: string }[]>(
        (await call('/api/pipelines', { cookie: researcher })).json
      )
    const published = pipelineOf(
      await managed(`/${added.id}/publish`, 'POST', { draftRevision: added.draftRevision })
    ).published
    assert(published, 'not published')
    const listed = (await offered()).find(({ id }) => id === published.id)
    assert(listed, 'a published pipeline is not offered')

    const create = () =>
      call('/api/sessions', {
        cookie: researcher,
        body: { title: 'E2E v2', ragEnabled: true, pipelineVersionId: published.id },
      })
    const setEnabled = (enabled: boolean) =>
      call(`/api/connections/${llm.id}`, { method: 'PUT', cookie: researcher, body: { enabled } })
    await setEnabled(false)
    const blocked = await create()
    assert(blocked.status === 409, `with a disabled connection: ${blocked.status}`)
    await setEnabled(true)

    if (listed.availability === 'available') {
      const created = await create()
      assert(created.status === 201, `status ${created.status} ${created.text}`)
      const session = dataOf<{ id: string; llmModel: string }>(created.json)
      assert(session.llmModel === config.llm.model, `model ${session.llmModel}`)
      const changed = { ...config, llm: { ...config.llm, temperature: 1 } }
      const { draftRevision } = pipelineOf(
        await managed(`/${added.id}/draft`, 'PUT', {
          name: 'E2E sessão',
          config: changed,
          draftRevision: added.draftRevision,
        })
      )
      await managed(`/${added.id}/publish`, 'POST', { draftRevision })
      const kept = await call(`/api/sessions/${session.id}`, {
        headers: { 'x-agent-secret': agentSecret },
      })
      const { pipeline } = dataOf<{ pipeline: { config: unknown } }>(kept.json)
      assert(isDeepStrictEqual(pipeline.config, config), 'publishing changed an existing session')
      await call(`/api/sessions/${session.id}/end`, { method: 'POST', cookie: researcher })
    }
    await managed(`/${added.id}/archived`, 'PUT', { archived: true })
    assert(!(await offered()).some(({ id }) => id === published.id), 'an archived one is offered')
    return blocked.status
  })
}

if (canAddConnections) {
  await check('a researcher chooses the default, which nothing replaces', async () => {
    const added = await call('/api/connections', {
      cookie: researcher,
      body: { ...NEW_CONNECTION, name: 'E2E LLM padrão' },
    })
    const llm = dataOf<E2EConnection>(added.json)
    createdConnectionIds.push(llm.id)
    const config = structuredClone(baseConfig)
    Object.assign(config.llm, {
      adapterId: 'openai-compatible',
      connectionRevisionId: llm.revisionId,
      model: 'e2e-model',
      temperature: 0.3,
    })

    // Only OpenRouter has several companies to choose from.
    const providers = `/api/connections/revisions/${llm.revisionId}/providers?model=e2e-model`
    const byStudent = await call(providers, { cookie: student })
    assert(byStudent.status === 403, `providers for a student: ${byStudent.status}`)
    const elsewhere = await call(providers, { cookie: researcher })
    assert(elsewhere.status === 404, `providers of another service: ${elsewhere.status}`)
    const routed = { ...config, llm: { ...config.llm, provider: 'groq' } }
    const ignored = pipelineOf(
      await managed('', 'POST', { name: 'E2E provedor ignorado', config: routed })
    )
    createdPipelineIds.push(ignored.id)
    const { draftRevision } = ignored
    const published = await managed(`/${ignored.id}/publish`, 'POST', { draftRevision })
    assert(published.status === 422, `published a provider nobody obeys: ${published.status}`)

    const publish = async (name: string) => {
      const draft = pipelineOf(await managed('', 'POST', { name, config }))
      createdPipelineIds.push(draft.id)
      const early = await managed(`/${draft.id}/default`, 'PUT', { isDefault: true })
      assert(early.status === 409, `a draft as the default: ${early.status}`)
      const { draftRevision } = draft
      return pipelineOf(await managed(`/${draft.id}/publish`, 'POST', { draftRevision }))
    }
    const pair = [await publish('E2E padrão A'), await publish('E2E padrão B')]
    const choices = await Promise.all(
      pair.map(({ id }) => managed(`/${id}/default`, 'PUT', { isDefault: true }))
    )
    const statuses = choices.map(({ status }) => status)
    assert(statuses.join() === '200,200', `two choices at once: ${statuses}`)
    const defaults = async () =>
      dataOf<PipelineVersion[]>((await call('/api/pipelines', { cookie: researcher })).json).filter(
        ({ isDefault }) => isDefault
      )
    const [chosen, ...others] = await defaults()
    assert(chosen && others.length === 0, `${others.length + 1} defaults`)
    const current = pair.find(({ published }) => published?.id === chosen.id)
    assert(current, 'the default is not one of the two')

    const archived = await managed(`/${current.id}/archived`, 'PUT', { archived: true })
    assert(archived.status === 409, `archiving the default: ${archived.status}`)

    const question = { question: 'O que é um laço?', topK: 1, minScore: 0 }
    const ask = () => call('/api/knowledge/playground', { cookie: researcher, body: question })
    const answered = await ask()
    // The search in the material needs Ollama; the answer without it does not.
    assert([200, 503].includes(answered.status), `playground: ${answered.status}`)
    const [sent] = receivedQuestions as { model: string; temperature: number }[]
    assert(sent?.model === 'e2e-model' && sent.temperature === 0.3, 'another LLM answered')
    if (answered.status === 200) {
      assert(dataOf<{ model: string }>(answered.json).model === 'e2e-model', 'another model')
    }

    const setEnabled = (enabled: boolean) =>
      call(`/api/connections/${llm.id}`, { method: 'PUT', cookie: researcher, body: { enabled } })
    await setEnabled(false)
    const [blocked, ...rest] = await defaults()
    assert(
      blocked?.id === chosen.id && rest.length === 0,
      'something took the place of the default'
    )
    assert(blocked.availability === 'needs_attention', `availability ${blocked.availability}`)
    const asked = receivedQuestions.length
    const refused = await ask()
    assert(refused.status === 409, `playground with a blocked default: ${refused.status}`)
    expectEnvelopeError(refused.json, 'PIPELINE_UNAVAILABLE')
    assert(receivedQuestions.length === asked, 'a disabled connection was used')

    await managed(`/${current.id}/default`, 'PUT', { isDefault: false })
    if (previousDefault) await managed(`/${previousDefault.id}/default`, 'PUT', { isDefault: true })
    assert((await defaults())[0]?.id === defaultPipeline?.id, 'the earlier default did not return')
    return refused.status
  })
}

await check('sending a creation again returns its session, with a single call room', async () => {
  assert(defaultPipeline, 'no default pipeline')
  const { id, name, version, config, availability } = defaultPipeline
  const isAvailable = availability === 'available'
  const before = await botRooms()
  const body = {
    title: 'E2E pipeline',
    ragEnabled: false,
    avatarEnabled: false,
    requestId: crypto.randomUUID(),
    ...(isAvailable && { pipelineVersionId: id }),
  }
  const send = (changes = {}) =>
    call('/api/sessions', { cookie: researcher, body: { ...body, ...changes } })
  const attempts = [...(await Promise.all([send(), send()])), await send()]
  const ids = attempts.map(({ json }) => dataOf<{ id: string }>(json).id)
  assert(new Set(ids).size === 1, `created ${new Set(ids).size} sessions`)
  const other = await send({ title: 'E2E outra' })
  assert(other.status === 409, `another session under the same id: ${other.status}`)
  assert((await botRooms()) === before + 1, 'more than one call room')
  pipelineSessionId = ids[0] ?? ''
  if (!isAvailable) {
    // Without Ollama no session gets a pipeline, and the next checks need one.
    await db
      .update(tutoringSessions)
      .set({
        pipelineVersionId: id,
        pipeline: { versionId: id, name, version, config: pipelineConfigSchema.parse(config) },
      })
      .where(eq(tutoringSessions.id, pipelineSessionId))
  }
  return attempts[0]?.status
})

await check('researchers and the agent read the pipeline; students never do', async () => {
  const list = await call('/api/sessions', { cookie: researcher })
  const agent = await call(`/api/sessions/${pipelineSessionId}`, {
    headers: { 'x-agent-secret': agentSecret },
  })
  type Read = { id: string; pipeline: { versionId: string; config: unknown } | null }
  const listed = dataOf<Read[]>(list.json).find(({ id }) => id === pipelineSessionId)
  for (const session of [listed, dataOf<Read>(agent.json)]) {
    assert(session?.pipeline?.versionId === defaultPipeline?.id, 'another version')
    assert(isDeepStrictEqual(session?.pipeline?.config, defaultPipeline?.config), 'other settings')
  }
  const plain = dataOf<Read[]>(list.json).find(({ id }) => id === ragSessionId)
  assert(plain?.pipeline === null, 'a pipeline was made up for a session without one')
  for (const path of ['open', `${pipelineSessionId}/summary`]) {
    const data = dataOf<object | object[]>(
      (await call(`/api/sessions/${path}`, { cookie: student })).json
    )
    const fields = [data].flat().flatMap(Object.keys)
    assert(fields.length > 0, `${path} is empty`)
    assert(!fields.some((name) => /pipeline|model/i.test(name)), `${path} tells the student`)
  }
  return agent.status
})

await check(
  'an agent that runs something else is refused, and the pipeline is exported',
  async () => {
    assert(defaultPipeline, 'no default pipeline')
    const { config } = defaultPipeline
    // The default is the environment's, or the one a researcher chose.
    const ranWith = (ttsModel?: string) => {
      if (config.schemaVersion !== 2) {
        const { schemaVersion, llmModel, speechService, vadModel, embeddingModel, ...worker } =
          config
        return { ...worker, ...(ttsModel ? { ttsModel } : {}) }
      }
      const { topK, minScore } = config.retrieval
      const tts = { ...config.tts, ...(ttsModel ? { model: ttsModel } : {}) }
      return { config: { ...config, retrieval: { topK, minScore }, tts } }
    }
    const report = (ttsModel?: string) =>
      call(`/api/sessions/${pipelineSessionId}/inference-config`, {
        headers: { 'x-agent-secret': agentSecret },
        body: {
          ...ranWith(ttsModel),
          codeVersion: null,
          agentsVersion: '0',
          promptVersion: '0',
          preemptiveGeneration: false,
        },
      })
    const other = await report('outra-voz')
    assert(other.status === 409, `another voice: ${other.status}`)
    expectEnvelopeError(other.json, 'PIPELINE_UNAVAILABLE')
    const same = await report()
    assert(same.status === 200, `its own configuration: ${same.status} ${same.text}`)
    for (const dataset of ['evaluations', 'interactions', 'discarded-turns', 'participants']) {
      const csv = await call(`/api/evaluations/export?dataset=${dataset}&format=csv`, {
        cookie: researcher,
      })
      assert(
        csv.text.includes('pipelineName,pipelineVersion,pipelineVersionId'),
        `${dataset}: none`
      )
    }
    return same.status
  }
)

await check('student lists the open sessions', async () => {
  const { status, json } = await call('/api/sessions/open', { cookie: student })
  assert(status === 200, `status ${status}`)
  const ids = dataOf<{ id: string }[]>(json).map((s) => s.id)
  assert(ids.includes(ragSessionId) && ids.includes(audioOnlySessionId), 'created sessions listed')
  return status
})

await check('a student never receives the condition of a session, only its call data', async () => {
  const full = await call('/api/sessions', { cookie: student })
  assert(full.status === 403, `full list: ${full.status}`)
  const detail = await call(`/api/sessions/${ragSessionId}`, { cookie: student })
  assert(detail.status === 401, `full session: ${detail.status}`)

  const open = await call('/api/sessions/open', { cookie: student })
  const listed = dataOf<{ id: string }[]>(open.json).find(({ id }) => id === ragSessionId)
  const summary = await call(`/api/sessions/${ragSessionId}/summary`, { cookie: student })
  assert(summary.status === 200, `summary: ${summary.status}`)
  for (const session of [listed, dataOf<object>(summary.json)]) {
    const fields = Object.keys(session ?? {}).sort()
    assert(fields.join() === 'callClient,id,status,title', `fields: ${fields}`)
  }
  return detail.status
})

await check('the questionnaire says whether to rate the avatar, and nothing else', async () => {
  for (const [sessionId, avatarRated] of [
    [ragSessionId, true],
    [audioOnlySessionId, false],
  ] as const) {
    const { status, json } = await call(`/api/evaluations/questionnaire/${sessionId}`, {
      cookie: student,
    })
    assert(status === 200, `status ${status}`)
    const received = JSON.stringify(dataOf(json))
    assert(received === JSON.stringify({ avatarRated }), received)
  }
  return 200
})

await check('agent reads session flags with x-agent-secret', async () => {
  const { status, json } = await call(`/api/sessions/${audioOnlySessionId}`, {
    headers: { 'x-agent-secret': agentSecret },
  })
  assert(status === 200, `status ${status}`)
  assert(dataOf<{ ragEnabled: boolean }>(json).ragEnabled === false, 'ragEnabled false')
  return status
})

await check('malformed session id returns 400 VALIDATION_ERROR', async () => {
  const { status, json } = await call('/api/sessions/not-a-uuid', {
    headers: { 'x-agent-secret': agentSecret },
  })
  assert(status === 400, `status ${status}`)
  expectEnvelopeError(json, 'VALIDATION_ERROR')
  return status
})

await check('missing session returns 404 NOT_FOUND', async () => {
  const { status, json } = await call(`/api/sessions/${crypto.randomUUID()}`, {
    headers: { 'x-agent-secret': agentSecret },
  })
  assert(status === 404, `status ${status}`)
  expectEnvelopeError(json, 'NOT_FOUND')
  return status
})

const inferenceConfig = {
  codeVersion: 'abc1234',
  agentsVersion: '1.9.3',
  promptVersion: 'e2e',
  llmProvider: 'ollama',
  temperature: 0.4,
  reasoningEffort: null,
  preemptiveGeneration: false,
  sttModel: 'whisper-e2e',
  sttLanguage: 'pt',
  ttsModel: 'piper-e2e',
  retrievalTopK: 4,
  retrievalMinScore: 0.35,
}

await check('a session keeps the configuration its first agent answered with', async () => {
  const report = (body: object, secret = agentSecret) =>
    call(`/api/sessions/${ragSessionId}/inference-config`, {
      headers: { 'x-agent-secret': secret },
      body,
    })
  const wrongSecret = await report(inferenceConfig, 'wrong-secret')
  assert(wrongSecret.status === 401, `wrong secret: ${wrongSecret.status}`)
  const responses = [await report(inferenceConfig), await report(inferenceConfig)]
  const statuses = responses.map(({ status }) => status).join()
  assert(statuses === '200,200', `same configuration twice: ${statuses}`)
  const changed = await report({ ...inferenceConfig, sttModel: 'whisper-other' })
  assert(changed.status === 409, `another configuration: ${changed.status}`)
  return 409
})

const turn = (sessionId: string, ragLatencyMs: number) => ({
  turnId: crypto.randomUUID(),
  sessionId,
  studentTranscript: 'Como funciona um laço for?',
  agentResponse: 'O que você acha que acontece a cada repetição?',
  answerEnding: 'complete',
  retrievedChunks: [],
  sttLatencyMs: 310,
  ragLatencyMs,
  llmTtftMs: 420,
  llmTotalLatencyMs: 1800,
  ttsLatencyMs: 150,
  totalE2eLatencyMs: 980,
})

await check('telemetry rejects a wrong agent secret (401)', async () => {
  const { status, json } = await call('/api/telemetry/logs', {
    headers: { 'x-agent-secret': 'wrong-secret' },
    body: turn(ragSessionId, 40),
  })
  assert(status === 401, `status ${status}`)
  expectEnvelopeError(json, 'UNAUTHORIZED')
  return status
})

await check('telemetry persists turns for both RAG conditions', async () => {
  for (const [sessionId, ragLatencyMs] of [
    [ragSessionId, 40],
    [ragSessionId, 60],
    [audioOnlySessionId, 0],
  ] as const) {
    const { status, text } = await call('/api/telemetry/logs', {
      headers: { 'x-agent-secret': agentSecret },
      body: turn(sessionId, ragLatencyMs),
    })
    assert(status === 201, `status ${status}: ${text}`)
  }
  return 201
})

await check('telemetry enforces ragLatencyMs = 0 when RAG is disabled (422)', async () => {
  const { status, json } = await call('/api/telemetry/logs', {
    headers: { 'x-agent-secret': agentSecret },
    body: turn(audioOnlySessionId, 55),
  })
  assert(status === 422, `status ${status}`)
  expectEnvelopeError(json, 'VALIDATION_ERROR')
  return status
})

await check(
  'a turn has the measurements of its session’s transcription mode, and no other',
  async () => {
    const post = (body: object) =>
      call('/api/telemetry/logs', { headers: { 'x-agent-secret': agentSecret }, body })
    const live = { sttLatencyMs: null, sttFirstPartialMs: 600, sttFinalizationMs: 700 }
    const otherMode = await post({ ...turn(ragSessionId, 40), ...live })
    assert(otherMode.status === 422, `live turn in a batch session: ${otherMode.status}`)
    const both = await post({ ...turn(ragSessionId, 40), sttFinalizationMs: 700 })
    assert(both.status === 400, `both measurements: ${both.status}`)
    const neither = await post({ ...turn(ragSessionId, 40), sttLatencyMs: null })
    assert(neither.status === 400, `no measurement: ${neither.status}`)
    return otherMode.status
  }
)

const discardedTurn = {
  turnId: crypto.randomUUID(),
  reason: 'end_of_speech_unknown',
  studentTranscript: 'E o while?',
  agentResponse: null,
  sttLatencyMs: 300,
  ragLatencyMs: 40,
  llmTtftMs: 410,
  llmTotalLatencyMs: 900,
  ttsLatencyMs: null,
}

await check(
  'discarded turns need the agent secret, a known reason and an existing session',
  async () => {
    const post = (body: object, secret = agentSecret) =>
      call('/api/telemetry/discarded-turns', { headers: { 'x-agent-secret': secret }, body })
    const wrongSecret = await post({ ...discardedTurn, sessionId: ragSessionId }, 'wrong-secret')
    assert(wrongSecret.status === 401, `wrong secret: ${wrongSecret.status}`)
    const unknownReason = await post({ ...discardedTurn, sessionId: ragSessionId, reason: 'other' })
    assert(unknownReason.status === 400, `unknown reason: ${unknownReason.status}`)
    const unknownSession = await post({ ...discardedTurn, sessionId: crypto.randomUUID() })
    assert(unknownSession.status === 404, `unknown session: ${unknownSession.status}`)
    const { status, text } = await post({ ...discardedTurn, sessionId: ragSessionId })
    assert(status === 201, `status ${status}: ${text}`)
    // A question nothing was heard of has no words and no measurement.
    const lost = await post({
      turnId: crypto.randomUUID(),
      sessionId: ragSessionId,
      reason: 'transcription_failed',
      studentTranscript: '',
      agentResponse: null,
      sttLatencyMs: null,
      ragLatencyMs: null,
      llmTtftMs: null,
      llmTotalLatencyMs: null,
      ttsLatencyMs: null,
    })
    assert(lost.status === 201, `lost question: ${lost.status}`)
    return status
  }
)

await check('a resent turn is recorded once, even while the first request is running', async () => {
  const post = (path: string, body: object) =>
    call(`/api/telemetry/${path}`, { headers: { 'x-agent-secret': agentSecret }, body })
  const resent = turn(ragSessionId, 50)
  for (const [path, body] of [
    ['logs', resent],
    ['discarded-turns', { ...discardedTurn, sessionId: ragSessionId }],
  ] as const) {
    const responses = await Promise.all([post(path, body), post(path, body)])
    responses.push(await post(path, body))
    const statuses = responses.map(({ status }) => status)
    assert(
      statuses.every((status) => status === 201),
      `${path}: ${statuses}`
    )
    const ids = new Set(responses.map(({ json }) => dataOf<{ id: string }>(json).id))
    assert(ids.size === 1, `${path}: ${ids.size} rows for one turn`)
  }

  const { status } = await post('logs', { ...resent, turnId: undefined })
  assert(status === 400, `without turnId: ${status}`)

  const rows = await db
    .select({ id: interactionLogs.id })
    .from(interactionLogs)
    .where(eq(interactionLogs.turnId, resent.turnId))
  assert(rows.length === 1, `${rows.length} rows in the database`)
  return 201
})

const evaluationAnswers = {
  susAnswers: [4, 2, 4, 2, 4, 2, 4, 2, 4, 2],
  tamPerceivedUsefulnessAnswers: [5, 4, 5, 4],
  tamPerceivedEaseOfUseAnswers: [3, 4, 5, 4],
}
const evaluate = (body: object) => call('/api/evaluations', { cookie: student, body })

await check('an evaluation with a missing answer is refused, not stored with a gap', async () => {
  const complete = { ...evaluationAnswers, sessionId: ragSessionId, avatarNaturalnessScore: 4 }
  const shortTam = await evaluate({ ...complete, tamPerceivedEaseOfUseAnswers: [3, 4, 5] })
  assert(shortTam.status === 400, `TAM with 3 of 4 answers: ${shortTam.status}`)
  const noAvatarScore = await evaluate({ ...complete, avatarNaturalnessScore: undefined })
  assert(noAvatarScore.status === 422, `avatar session without score: ${noAvatarScore.status}`)
  expectEnvelopeError(noAvatarScore.json, 'VALIDATION_ERROR')
  return 422
})

await check('student submits SUS/TAM evaluation and gets the official SUS score', async () => {
  const { status, json, text } = await evaluate({
    ...evaluationAnswers,
    sessionId: ragSessionId,
    avatarNaturalnessScore: 4,
  })
  assert(status === 201, `status ${status}: ${text}`)
  const evaluation = dataOf<{ susCalculatedScore: number; tamPerceivedUsefulness: number }>(json)
  assert(evaluation.susCalculatedScore === 75, `SUS ${evaluation.susCalculatedScore}`)
  assert(evaluation.tamPerceivedUsefulness === 4.5, `TAM PU ${evaluation.tamPerceivedUsefulness}`)
  return status
})

await check('evaluations sent at the same time are recorded once', async () => {
  const body = { ...evaluationAnswers, sessionId: audioOnlySessionId }
  const responses = await Promise.all(Array.from({ length: 5 }, () => evaluate(body)))
  const statuses = responses.map(({ status }) => status).sort()
  assert(statuses.join() === '201,409,409,409,409', statuses.join())
  return 201
})

await check('duplicate evaluation by the same student returns 409 CONFLICT', async () => {
  const { status, json } = await evaluate({
    ...evaluationAnswers,
    sessionId: ragSessionId,
    avatarNaturalnessScore: 2,
  })
  assert(status === 409, `status ${status}`)
  expectEnvelopeError(json, 'CONFLICT')
  return status
})

await check('avatar score on an audio-only session returns 422', async () => {
  const { status, json } = await evaluate({
    ...evaluationAnswers,
    sessionId: audioOnlySessionId,
    avatarNaturalnessScore: 5,
  })
  assert(status === 422, `status ${status}`)
  expectEnvelopeError(json, 'VALIDATION_ERROR')
  return status
})

await check('analytics returns all four design cells with aggregates', async () => {
  const { status, json } = await call('/api/telemetry/analytics', { cookie: researcher })
  assert(status === 200, `status ${status}`)
  const { conditions } = dataOf<{
    conditions: {
      ragEnabled: boolean
      avatarEnabled: boolean
      turnCount: number
      discardedTurnCount: number
      latency: Record<string, { mean: number; p50: number; p95: number; stdDev: number }> | null
      susScore: { mean: number } | null
    }[]
  }>(json)
  assert(conditions.length === 4, `cells ${conditions.length}`)
  const ragCell = conditions.find((c) => c.ragEnabled && c.avatarEnabled)
  const audioCell = conditions.find((c) => !c.ragEnabled && !c.avatarEnabled)
  assert(ragCell?.latency && ragCell.turnCount >= 2, 'RAG cell has turns')
  assert(typeof ragCell.latency.ragLatencyMs?.p95 === 'number', 'p95 is numeric')
  assert(ragCell.discardedTurnCount >= 1, 'RAG cell counts its discarded turn')
  assert(audioCell?.discardedTurnCount === 0, 'audio-only cell has no discarded turn')
  assert(ragCell.susScore !== null, 'RAG cell has SUS aggregate')
  assert(audioCell?.latency?.ragLatencyMs?.mean === 0, 'audio-only cell has 0 RAG latency')
  return status
})

await check('analytics counts the evaluations behind the scores of each cell', async () => {
  const { status, json } = await call('/api/telemetry/analytics', { cookie: researcher })
  const { conditions } = dataOf<{
    conditions: { ragEnabled: boolean; avatarEnabled: boolean; evaluationCount: number }[]
  }>(json)
  const exported = await call('/api/evaluations/export?format=json', { cookie: researcher })
  const rows = dataOf<{ ragEnabled: boolean; avatarEnabled: boolean }[]>(exported.json)
  for (const { ragEnabled, avatarEnabled, evaluationCount } of conditions) {
    const expected = rows.filter(
      (row) => row.ragEnabled === ragEnabled && row.avatarEnabled === avatarEnabled
    ).length
    assert(evaluationCount === expected, `${evaluationCount} counted, ${expected} exported`)
  }
  assert(rows.length > 0, 'no evaluation to count')
  return status
})

await check('analytics never mix the two transcription modes', async () => {
  const read = (mode: string) =>
    call(`/api/telemetry/analytics?sttMode=${mode}`, { cookie: researcher })
  type Cells = { conditions: { turnCount: number; latency: Record<string, unknown> | null }[] }
  const batch = dataOf<Cells>((await read('batch')).json).conditions
  const measured = batch.find(({ latency }) => latency)?.latency ?? {}
  assert('sttLatencyMs' in measured, 'batch has the time of its requests')
  assert(!('sttFinalizationMs' in measured), 'batch has no live measurement')
  const live = dataOf<Cells>((await read('streaming')).json).conditions
  assert(live.length === 4, `live cells ${live.length}`)
  assert(
    live.every(({ latency }) => !latency || !('sttLatencyMs' in latency)),
    'live turns have no request time'
  )
  const unknown = await read('other')
  assert(unknown.status === 400, `unknown mode: ${unknown.status}`)
  return unknown.status
})

await check(
  'analytics of a pipeline count one version, in its own transcription mode',
  async () => {
    const pipelineKey = crypto.randomUUID()
    createdPipelineIds.push(pipelineKey)
    const live = structuredClone(baseConfig)
    live.stt.mode = 'streaming'
    const versions = await db
      .insert(pipelineVersions)
      .values(
        [baseConfig, live, baseConfig].map((config, index) => ({
          pipelineKey,
          version: index + 1,
          name: 'E2E métricas',
          config,
          fingerprint: `e2e-${index}`,
        }))
      )
      .returning()
    const [batchVersion, liveVersion, unused] = versions
    assert(batchVersion && liveVersion && unused, 'no versions')
    const sessions = await db
      .insert(tutoringSessions)
      .values(
        [batchVersion, liveVersion, liveVersion].map(({ id, name, version, config }) => ({
          title: 'E2E métricas',
          livekitRoomName: `e2e-${crypto.randomUUID()}`,
          ragEnabled: false,
          avatarEnabled: false,
          status: 'ended' as const,
          pipelineVersionId: id,
          pipeline: { versionId: id, name, version, config },
        }))
      )
      .returning({ id: tutoringSessions.id })
    try {
      const timed = (
        index: number,
        totalE2eLatencyMs: number,
        sttFinalizationMs: number | null
      ) => ({
        ...turn(sessions[index]?.id ?? '', 0),
        answerEnding: 'complete' as const,
        sttLatencyMs: sttFinalizationMs === null ? 310 : null,
        sttFinalizationMs,
        totalE2eLatencyMs,
      })
      await db
        .insert(interactionLogs)
        .values([timed(0, 5000, null), timed(1, 1000, 600), timed(2, 3000, 800)])

      type Read = {
        sttMode: string
        conditions: {
          sessionCount: number
          turnCount: number
          latency: Record<string, { mean: number }> | null
        }[]
      }
      const path = '/api/telemetry/analytics'
      const read = async (query: string) =>
        dataOf<Read>((await call(`${path}?${query}`, { cookie: researcher })).json)
      const sum = ({ conditions }: Read, key: 'sessionCount' | 'turnCount') =>
        conditions.reduce((total, condition) => total + condition[key], 0)

      // The version says the mode, even when the request names the other one.
      const ofLive = await read(`pipelineVersionId=${liveVersion.id}&sttMode=batch`)
      assert(ofLive.sttMode === 'streaming', `mode ${ofLive.sttMode}`)
      assert(sum(ofLive, 'sessionCount') === 2, `sessions ${sum(ofLive, 'sessionCount')}`)
      assert(sum(ofLive, 'turnCount') === 2, `turns ${sum(ofLive, 'turnCount')}`)
      const measured = ofLive.conditions.find(({ latency }) => latency)?.latency
      assert(measured?.totalE2eLatencyMs?.mean === 2000, 'turns of another version were averaged')
      assert(measured.sttFinalizationMs?.mean === 700, 'no live measurement')
      const ofBatch = await read(`pipelineVersionId=${batchVersion.id}`)
      assert(ofBatch.sttMode === 'batch' && sum(ofBatch, 'turnCount') === 1, 'the batch version')
      const ofUnused = await read(`pipelineVersionId=${unused.id}`)
      assert(ofUnused.conditions.length === 4, 'a version without sessions has its cells')
      assert(
        ofUnused.conditions.every(({ latency }) => latency === null),
        'latency of nothing'
      )

      const list = await call(`${path}/pipelines`, { cookie: researcher })
      const ids = versions.map(({ id }) => id)
      const mine = dataOf<{ versionId: string; sttMode: string; sessionCount: number }[]>(
        list.json
      ).filter(({ versionId }) => ids.includes(versionId))
      const counts = new Map(mine.map(({ versionId, sessionCount }) => [versionId, sessionCount]))
      assert(counts.size === 2, `${counts.size} versions listed, 2 have sessions`)
      assert(
        counts.get(liveVersion.id) === 2 && counts.get(batchVersion.id) === 1,
        'session counts'
      )

      const unknown = await call(`${path}?pipelineVersionId=${crypto.randomUUID()}`, {
        cookie: researcher,
      })
      assert(unknown.status === 404, `unknown version: ${unknown.status}`)
      const invalid = await call(`${path}?pipelineVersionId=1`, { cookie: researcher })
      assert(invalid.status === 400, `invalid version: ${invalid.status}`)
      const asStudent = await call(`${path}/pipelines`, { cookie: student })
      assert(asStudent.status === 403, `as a student: ${asStudent.status}`)
      return list.status
    } finally {
      const ids = sessions.map(({ id }) => id)
      await db.delete(tutoringSessions).where(inArray(tutoringSessions.id, ids))
    }
  }
)

await check('student cannot read analytics (403)', async () => {
  const { status, json } = await call('/api/telemetry/analytics', { cookie: student })
  assert(status === 403, `status ${status}`)
  expectEnvelopeError(json, 'FORBIDDEN')
  return status
})

await check(
  'discarded turns are exported apart from the valid ones, unmeasured as null',
  async () => {
    const read = async (dataset: string) => {
      const response = await call(`/api/evaluations/export?dataset=${dataset}&format=json`, {
        cookie: researcher,
      })
      assert(response.status === 200, `${dataset}: ${response.status}`)
      return dataOf<
        {
          sessionId: string
          studentTranscript: string
          ttsLatencyMs: number | null
          reason?: string
        }[]
      >(response.json).filter((row) => row.sessionId === ragSessionId)
    }
    const [discarded, valid] = [await read('discarded-turns'), await read('interactions')]
    const nullTts = discarded.every((row) => row.ttsLatencyMs === null)
    assert(discarded.length === 2 && nullTts, `${discarded.length} rows, null TTS: ${nullTts}`)
    const lost = discarded.find((row) => row.reason === 'transcription_failed')
    assert(lost?.studentTranscript === '', 'the lost question is exported without words')
    assert(
      valid.every((row) => row.studentTranscript !== discardedTurn.studentTranscript),
      'mixed'
    )
    return 200
  }
)

await check('each TAM answer is exported, in questionnaire order', async () => {
  const { status, json } = await call('/api/evaluations/export?dataset=evaluations&format=json', {
    cookie: researcher,
  })
  const row = dataOf<Record<string, unknown>[]>(json).find(
    (item) => item.sessionId === ragSessionId
  )
  const answers = [1, 2, 3, 4].flatMap((item) => [
    row?.[`tamUsefulness${item}`],
    row?.[`tamEaseOfUse${item}`],
  ])
  assert(answers.join() === '5,3,4,4,5,5,4,4', answers.join())
  return status
})

await check('every export carries the configuration, empty where none was recorded', async () => {
  for (const dataset of ['evaluations', 'interactions', 'discarded-turns']) {
    const { json } = await call(`/api/evaluations/export?dataset=${dataset}&format=json`, {
      cookie: researcher,
    })
    const rows = dataOf<Record<string, unknown>[]>(json)
    const recorded = rows.find((row) => row.sessionId === ragSessionId)
    assert(recorded?.sttModel === 'whisper-e2e', `${dataset}: STT ${recorded?.sttModel}`)
    assert(recorded.embeddingModel, `${dataset}: no embedding model`)
    const unknown = rows.find((row) => row.sessionId === audioOnlySessionId)
    assert(!unknown || unknown.sttModel === null, `${dataset}: STT ${unknown?.sttModel}`)
    const csv = await call(`/api/evaluations/export?dataset=${dataset}&format=csv`, {
      cookie: researcher,
    })
    const header = csv.text.split('\n')[0] ?? ''
    assert(header.includes(',promptVersion,'), `${dataset}: CSV header`)
    assert(header.includes(',callRoomEncrypted,'), `${dataset}: CSV without the call encryption`)
  }
  return 200
})

await check('export returns CSV evaluations and JSON interactions', async () => {
  const csv = await call('/api/evaluations/export?dataset=evaluations&format=csv', {
    cookie: researcher,
  })
  assert(csv.status === 200, `status ${csv.status}`)
  assert(csv.response.headers.get('content-type')?.startsWith('text/csv'), 'csv content-type')
  assert(csv.text.startsWith('evaluationId,sessionId,'), 'csv header')
  const json = await call('/api/evaluations/export?dataset=interactions&format=json', {
    cookie: researcher,
  })
  assert(json.status === 200, `status ${json.status}`)
  assert(dataOf<unknown[]>(json.json).length >= 3, 'interaction rows')
  return json.status
})

await check('the export of one session has all its rows and no others', async () => {
  const read = async (query: string) => {
    const { status, json } = await call(`/api/evaluations/export?format=json&${query}`, {
      cookie: researcher,
    })
    assert(status === 200, `${query}: ${status}`)
    return dataOf<{ sessionId: string }[]>(json)
  }
  for (const [dataset, expected] of [
    ['evaluations', 1],
    ['interactions', 3],
    ['discarded-turns', 2],
    ['participants', 0],
  ] as const) {
    const rows = await read(`dataset=${dataset}&sessionId=${ragSessionId}`)
    assert(rows.length === expected, `${dataset}: ${rows.length} rows`)
    assert(
      rows.every((row) => row.sessionId === ragSessionId),
      `${dataset}: rows of another session`
    )
  }
  const csv = await call(`/api/evaluations/export?sessionId=${ragSessionId}`, {
    cookie: researcher,
  })
  const file = csv.response.headers.get('content-disposition')
  assert(file?.includes(`monibot-evaluations-${ragSessionId}-`), `file name: ${file}`)

  const unknown = await call(`/api/evaluations/export?sessionId=${crypto.randomUUID()}`, {
    cookie: researcher,
  })
  assert(unknown.status === 404, `unknown session: ${unknown.status}`)
  const invalid = await call('/api/evaluations/export?sessionId=1', { cookie: researcher })
  assert(invalid.status === 400, `invalid id: ${invalid.status}`)
  const byStudent = await call(`/api/evaluations/export?sessionId=${audioOnlySessionId}`, {
    cookie: student,
  })
  assert(byStudent.status === 403, `student: ${byStudent.status}`)
  return csv.status
})

await check('valid turns are counted per session, for researchers only', async () => {
  const { status, json } = await call('/api/sessions/turn-counts', { cookie: researcher })
  assert(status === 200, `status ${status}`)
  const counts = new Map(
    dataOf<{ sessionId: string; turnCount: number }[]>(json).map((row) => [
      row.sessionId,
      row.turnCount,
    ])
  )
  assert(counts.get(ragSessionId) === 3, `RAG session: ${counts.get(ragSessionId)}`)
  assert(counts.get(audioOnlySessionId) === 1, `audio only: ${counts.get(audioOnlySessionId)}`)

  const byStudent = await call('/api/sessions/turn-counts', { cookie: student })
  assert(byStudent.status === 403, `student: ${byStudent.status}`)
  expectEnvelopeError(byStudent.json, 'FORBIDDEN')
  const signedOut = await call('/api/sessions/turn-counts')
  assert(signedOut.status === 401, `signed out: ${signedOut.status}`)
  return status
})

const enterCall = async (sessionId: string, cookie: string) => {
  const { status, json, text, response } = await call(`/api/sessions/${sessionId}/call`, {
    cookie,
    method: 'POST',
  })
  assert(status === 200, `entering: ${status} ${text}`)
  assert(response.headers.get('cache-control') === 'no-store', 'credentials must not be cached')
  return dataOf<{ userId: string; deviceId: string; accessToken: string }>(json)
}
const reportArrival = (sessionId: string, body: object, secret = agentSecret) =>
  call(`/api/sessions/${sessionId}/student-arrival`, {
    headers: { 'x-agent-secret': secret },
    body,
  })

interface Participant {
  sessionId: string
  userId: string | null
  name: string | null
  joinedAt: string
}

await check('whoever joins the call is listed by name and exported without it', async () => {
  const { userId, accessToken } = await enterCall(ragSessionId, student)
  olderCallToken = accessToken
  await enterCall(audioOnlySessionId, student)
  const joinedAt = new Date(Date.now() - 60_000).toISOString()
  const arrival = await reportArrival(ragSessionId, { matrixUserId: userId, joinedAt })
  assert(arrival.status === 200, `arrival: ${arrival.status}`)

  const { status, json } = await call('/api/sessions/participants', { cookie: researcher })
  assert(status === 200, `status ${status}`)
  const participants = dataOf<Participant[]>(json)
  const joined = participants.filter((row) => row.sessionId === ragSessionId)
  assert(joined.length === 1, `${joined.length} participants for one student`)
  assert(joined[0]?.name === 'E2E student', `name ${joined[0]?.name}`)
  assert(joined[0].joinedAt === joinedAt, `joined at ${joined[0].joinedAt}`)
  assert(
    !participants.some((row) => row.sessionId === audioOnlySessionId),
    'asking for credentials is not joining the call'
  )

  const read = async (dataset: string) => {
    const response = await call(`/api/evaluations/export?dataset=${dataset}&format=json`, {
      cookie: researcher,
    })
    return dataOf<Record<string, unknown>[]>(response.json).find(
      (row) => row.sessionId === ragSessionId
    )
  }
  const [exported, evaluation] = [await read('participants'), await read('evaluations')]
  assert(exported?.userId && exported.userId === evaluation?.userId, 'same student in both exports')
  assert(!JSON.stringify(exported).includes('E2E student'), 'the export carries the name')
  return status
})

await check(
  'an open session from before the encrypted calls takes no entry, only exports',
  async () => {
    // One whose participants shared a password, kept sealed until the session ends.
    await db
      .update(tutoringSessions)
      .set({ callRoomEncrypted: false, e2eeKeyCiphertext: 'v1.sealed.password' })
      .where(eq(tutoringSessions.id, ragSessionId))
    const entry = await call(`/api/sessions/${ragSessionId}/call`, {
      cookie: student,
      method: 'POST',
    })
    assert(entry.status === 409, `status ${entry.status}`)
    expectEnvelopeError(entry.json, 'SESSION_OUTDATED')
    const open = await call('/api/sessions/open', { cookie: student })
    assert(open.status === 200 && !open.text.includes(ragSessionId), 'listed as joinable')
    const all = await call('/api/sessions', { cookie: researcher })
    assert(all.text.includes(ragSessionId), 'the researcher lost sight of it')
    for (const dataset of ['evaluations', 'interactions']) {
      const { json } = await call(`/api/evaluations/export?dataset=${dataset}&format=json`, {
        cookie: researcher,
      })
      const rows = dataOf<Record<string, unknown>[]>(json)
      const row = rows.find(({ sessionId }) => sessionId === ragSessionId)
      assert(row?.callRoomEncrypted === false, `${dataset}: not exported as unencrypted`)
    }
    return entry.status
  }
)

await check('matrix appservice transaction rejects a wrong homeserver token (401)', async () => {
  const { status } = await call('/api/matrix/_matrix/app/v1/transactions/txn-bad', {
    method: 'PUT',
    headers: { authorization: 'Bearer wrong' },
    body: { events: [] },
  })
  assert(status === 401, `status ${status}`)
  return status
})

await check(
  'matrix appservice takes any transaction, or the homeserver would resend it forever',
  async () => {
    const { status, json } = await call(
      `/api/matrix/_matrix/app/v1/transactions/txn-${Date.now()}`,
      {
        method: 'PUT',
        headers: { authorization: `Bearer ${matrixSecret}` },
        body: {
          events: [
            { type: 'm.room.message', room_id: '!x:monibot.test', content: { body: 'oi' } },
            { type: 'm.room.encrypted', room_id: matrixRoomId, content: {} },
            { type: 'm.rtc.member', content: 'malformed' },
          ],
        },
      }
    )
    assert(status === 200, `status ${status}`)
    assert(JSON.stringify(json) === '{}', `body ${JSON.stringify(json)}`)
    return status
  }
)

await check('agent presence rejects a missing agent secret (401)', async () => {
  const { status, json } = await call(`/api/sessions/${ragSessionId}/agent-presence`, {
    body: { state: 'joined' },
  })
  assert(status === 401, `status ${status}`)
  expectEnvelopeError(json, 'UNAUTHORIZED')
  return status
})

await check('agent events relay rejects a caller without the agent secret (401)', async () => {
  const { status, json } = await call(`/api/sessions/${ragSessionId}/agent-events`, {
    body: { state: 'idle', at: Date.now() },
  })
  assert(status === 401, `status ${status}`)
  expectEnvelopeError(json, 'UNAUTHORIZED')
  return status
})

await check('agent speech relay rejects a caller without the agent secret (401)', async () => {
  const { status, json } = await call(`/api/sessions/${ragSessionId}/agent-speech`, {
    body: { speechId: crypto.randomUUID(), at: Date.now(), text: 'Olá' },
  })
  assert(status === 401, `status ${status}`)
  expectEnvelopeError(json, 'UNAUTHORIZED')
  return status
})

await check('student speech relay rejects a caller without the agent secret (401)', async () => {
  const { status, json } = await call(`/api/sessions/${ragSessionId}/student-speech`, {
    body: { at: Date.now(), text: 'Olá' },
  })
  assert(status === 401, `status ${status}`)
  expectEnvelopeError(json, 'UNAUTHORIZED')
  return status
})

await check('agent events relay accepts the agent and reports open viewers (202)', async () => {
  const { status, json } = await call(`/api/sessions/${ragSessionId}/agent-events`, {
    headers: { 'x-agent-secret': agentSecret },
    body: { state: 'thinking', at: Date.now() },
  })
  assert(status === 202, `status ${status}`)
  assert(dataOf<{ listeners: number }>(json).listeners === 0, 'no viewers connected')
  return status
})

await check('the routes of the shared call password are gone (404)', async () => {
  const key = await call(`/api/sessions/${ragSessionId}/e2ee-key`, {
    headers: { 'x-agent-secret': agentSecret },
  })
  assert(key.status === 404, `password: ${key.status}`)
  const webhook = await call('/api/sessions/matrix-webhook', {
    headers: { authorization: `Bearer ${matrixSecret}` },
    body: {},
  })
  assert(webhook.status === 404, `webhook: ${webhook.status}`)
  return webhook.status
})

await check('the routes replaced by /call and /events are gone (404)', async () => {
  const credentials = await call(`/api/sessions/${ragSessionId}/matrix-credentials`, {
    cookie: student,
    method: 'POST',
  })
  assert(credentials.status === 404, `credentials status ${credentials.status}`)
  const stream = await call(`/api/sessions/${ragSessionId}/agent-events`, { cookie: student })
  assert(stream.status === 404, `stream status ${stream.status}`)
  return stream.status
})

/** Opens the session's event stream; `next` waits for the next event other than a ping. */
async function openSessionEvents(sessionId: string) {
  const connection = new AbortController()
  const response = await fetch(`${baseUrl}/api/sessions/${sessionId}/events`, {
    headers: { cookie: student },
    signal: AbortSignal.any([connection.signal, AbortSignal.timeout(20_000)]),
  })
  assert(response.status === 200 && response.body, `stream status ${response.status}`)
  const cacheControl = response.headers.get('cache-control')
  assert(cacheControl === 'no-cache, no-transform', `cache-control ${cacheControl}`)
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  const next = async (): Promise<SessionEvent | 'closed'> => {
    for (;;) {
      const end = buffer.indexOf('\n\n')
      if (end === -1) {
        const { done, value } = await reader.read()
        if (done) return 'closed'
        buffer += value
        continue
      }
      const lines = buffer.slice(0, end).split('\n')
      buffer = buffer.slice(end + 2)
      const field = (name: string) =>
        lines.find((line) => line.startsWith(`${name}: `))?.slice(name.length + 2) ?? ''
      const type = field('event')
      if (type === 'ping') continue
      assert(type in sessionEventSchemas, `unknown event ${type}`)
      const schema = sessionEventSchemas[type as SessionEventType]
      return { type, data: schema.parse(JSON.parse(field('data'))) } as SessionEvent
    }
  }
  /** The next event must be exactly this one. */
  const expectNext = async (expected: SessionEvent | 'closed') => {
    const received = await next()
    assert(
      isDeepStrictEqual(received, expected),
      `expected ${JSON.stringify(expected)}, got ${JSON.stringify(received)}`
    )
  }
  return { expectNext, disconnect: () => connection.abort() }
}

await check('session events require a signed-in user and an existing session', async () => {
  const anonymous = await call(`/api/sessions/${ragSessionId}/events`)
  assert(anonymous.status === 401, `anonymous: ${anonymous.status}`)
  const missing = await call(`/api/sessions/${crypto.randomUUID()}/events`, { cookie: student })
  assert(missing.status === 404, `missing session: ${missing.status}`)
  expectEnvelopeError(missing.json, 'NOT_FOUND')
  return missing.status
})

await check(
  'session events start with the current state, follow the call and stop at its end',
  async () => {
    const created = await call('/api/sessions', {
      cookie: researcher,
      body: { title: 'E2E eventos' },
    })
    const session = dataOf<{ id: string }>(created.json)
    const report = async (path: string, body: object) => {
      const { status, text } = await call(`/api/sessions/${session.id}/${path}`, {
        headers: { 'x-agent-secret': agentSecret },
        body,
      })
      assert(status === 200 || status === 202, `${path}: ${status} ${text}`)
    }
    const at = Date.now()
    const question = { state: 'thinking' as const, at, studentTranscript: 'O que é um laço?' }

    try {
      // Before MoniBot reports his presence: it calls him, and nobody in LiveKit means he is gone.
      const credentials = await call(`/api/sessions/${session.id}/call`, {
        cookie: student,
        method: 'POST',
      })
      const { userId } = dataOf<{ userId: string }>(credentials.json)
      const first = await openSessionEvents(session.id)
      await first.expectNext({
        type: 'snapshot',
        data: {
          status: 'scheduled',
          studentJoinedAt: null,
          agentPresent: false,
          agentState: null,
        },
      })
      await report('agent-presence', { state: 'joined' })
      await first.expectNext({ type: 'agent-presence', data: { present: true } })
      await report('agent-presence', { state: 'heartbeat' })
      await report('agent-events', question)
      await first.expectNext({ type: 'agent-state', data: question })
      const speech = { speechId: crypto.randomUUID(), at: at + 1, text: 'Pense em' }
      await report('agent-speech', speech)
      await first.expectNext({ type: 'agent-speech', data: speech })
      const words = { at: at + 2, text: 'Mas e', confirmedLength: 3, awaitingWords: false }
      await report('student-speech', words)
      await first.expectNext({ type: 'student-speech', data: words })

      const joinedAt = new Date().toISOString()
      await report('student-arrival', { matrixUserId: userId, joinedAt })
      await first.expectNext({ type: 'student-joined', data: { joinedAt } })
      first.disconnect()

      const second = await openSessionEvents(session.id)
      await second.expectNext({
        type: 'snapshot',
        data: {
          status: 'active',
          studentJoinedAt: joinedAt,
          agentPresent: true,
          agentState: { state: 'thinking', at },
        },
      })
      await report('agent-presence', { state: 'left' })
      await second.expectNext({ type: 'agent-presence', data: { present: false } })
      await call(`/api/sessions/${session.id}/end`, { cookie: researcher, method: 'POST' })
      await second.expectNext({ type: 'ended', data: { status: 'ended' } })
      await second.expectNext('closed')

      const afterEnd = await openSessionEvents(session.id)
      await afterEnd.expectNext({
        type: 'snapshot',
        data: {
          status: 'ended',
          studentJoinedAt: joinedAt,
          agentPresent: false,
          agentState: null,
        },
      })
      await afterEnd.expectNext('closed')
    } finally {
      await call(`/api/sessions/${session.id}/end`, { cookie: researcher, method: 'POST' })
    }
    return 200
  }
)

await check('entering a call forgets a MoniBot whose worker died without saying so', async () => {
  const created = await call('/api/sessions', {
    cookie: researcher,
    body: { title: 'E2E MoniBot morto' },
  })
  const { id } = dataOf<{ id: string }>(created.json)
  const nobody = { status: 'scheduled' as const, studentJoinedAt: null, agentState: null }
  try {
    const dead = await call(`/api/sessions/${id}/agent-presence`, {
      headers: { 'x-agent-secret': agentSecret },
      body: { state: 'joined' },
    })
    assert(dead.status === 200, `presence: ${dead.status}`)
    const before = await openSessionEvents(id)
    await before.expectNext({ type: 'snapshot', data: { ...nobody, agentPresent: true } })

    const entry = await call(`/api/sessions/${id}/call`, { cookie: student, method: 'POST' })
    assert(entry.status === 200, `entering: ${entry.status}`)
    // Who follows the session from here on must not take him for the one that was called.
    const after = await openSessionEvents(id)
    await after.expectNext({ type: 'snapshot', data: { ...nobody, agentPresent: false } })
    await before.expectNext({ type: 'agent-presence', data: { present: false } })
    before.disconnect()
    after.disconnect()
    return entry.status
  } finally {
    await call(`/api/sessions/${id}/end`, { cookie: researcher, method: 'POST' })
  }
})

await check(
  'sessions from before the Matrix call rooms are kept but cannot be joined',
  async () => {
    const [row] = await db
      .insert(tutoringSessions)
      .values({ title: 'E2E legacy', livekitRoomName: 'e2e-legacy', callClient: 'livekit_web' })
      .returning()
    assert(row, 'legacy row inserted')
    legacySessionId = row.id
    const read = await call(`/api/sessions/${legacySessionId}`, {
      headers: { 'x-agent-secret': agentSecret },
    })
    assert(read.status === 200, `status ${read.status}`)
    assert(
      dataOf<{ callClient: string }>(read.json).callClient === 'livekit_web',
      'call client kept'
    )
    const open = await call('/api/sessions/open', { cookie: student })
    assert(open.status === 200 && !open.text.includes(legacySessionId), 'listed as joinable')
    const credentials = await call(`/api/sessions/${legacySessionId}/call`, {
      cookie: student,
      method: 'POST',
    })
    assert(credentials.status === 409, `credentials status ${credentials.status}`)
    expectEnvelopeError(credentials.json, 'SESSION_OUTDATED')
    return credentials.status
  }
)

// Documents present before this run are never touched by the cleanup.
const createdDocumentIds: string[] = []
const knownDocumentIds = new Set(
  dataOf<{ id: string }[]>(
    (await call('/api/knowledge/documents', { cookie: researcher })).json
  ).map((d) => d.id)
)

await check(
  'document ingestion indexes (or fails visibly with 503 if Ollama is down)',
  async () => {
    const { status, json } = await call('/api/knowledge/documents', {
      cookie: researcher,
      body: {
        title: 'E2E Laços',
        category: 'lecture_slides',
        rawText:
          '# Laços\n\nO for repete um bloco.\n\n```python\nfor i in range(3):\n    print(i)\n```',
      },
    })
    const list = await call('/api/knowledge/documents', { cookie: student })
    const document = dataOf<{ id: string; title: string; status: string }[]>(list.json)
      .filter((d) => d.title === 'E2E Laços' && !knownDocumentIds.has(d.id))
      .at(0)
    if (document) createdDocumentIds.push(document.id)
    if (status === 503) {
      expectEnvelopeError(json, 'UPSTREAM_UNAVAILABLE')
      assert(document?.status === 'failed', `document status ${document?.status}`)
    } else {
      assert(status === 201, `status ${status}`)
      assert(document?.status === 'indexed', `document status ${document?.status}`)
    }
    return status
  }
)

const asToken = required('MATRIX_AS_TOKEN')
let callSessionId = ''
let callRoomId = ''
let issuedAccessToken = ''

/** Room state as the appservice bot, to check what the API created. */
async function botRoomState(roomId: string) {
  const url = new URL(`/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state`, homeserverUrl)
  url.searchParams.set('user_id', botUserId)
  const response = await fetch(url, { headers: { authorization: `Bearer ${asToken}` } })
  const body: unknown = await response.json().catch(() => undefined)
  return { status: response.status, events: Array.isArray(body) ? body : [] }
}

/** A Matrix API call of the appservice's bot. */
async function asBot(path: string, method: string, body?: unknown) {
  const url = new URL(path, homeserverUrl)
  url.searchParams.set('user_id', botUserId)
  const response = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${asToken}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  assert(response.status === 200, `${method} ${url.pathname}: ${response.status}`)
  return response.json()
}

async function matrixWhoamiStatus(accessToken: string) {
  const response = await fetch(new URL('/_matrix/client/v3/account/whoami', homeserverUrl), {
    headers: { authorization: `Bearer ${accessToken}` },
  })
  return response.status
}

await check('a session gets its own invite-only, encrypted Matrix call room', async () => {
  const { status, json, text } = await call('/api/sessions', {
    cookie: researcher,
    body: { title: 'E2E chamada' },
  })
  assert(status === 201, `status ${status}: ${text}`)
  const session = dataOf<{ id: string; matrixRoomId: string }>(json)
  callSessionId = session.id
  callRoomId = session.matrixRoomId
  const state = await botRoomState(callRoomId)
  assert(state.status === 200, `room state status ${state.status}`)
  const content = (type: string) =>
    (
      state.events.find((event: { type?: string }) => event.type === type) as
        | { content?: Record<string, unknown> }
        | undefined
    )?.content
  assert(content('m.room.join_rules')?.join_rule === 'invite', 'invite-only room')
  const events = content('m.room.power_levels')?.events as Record<string, number> | undefined
  assert(events?.['org.matrix.msc3401.call.member'] === 0, 'members may publish call memberships')
  assert(events?.['m.rtc.member'] === 0, 'members may publish sticky call memberships')
  assert(content('org.matrix.msc4143.rtc.slot')?.status === 'open', 'the call slot is open')
  assert(content('m.room.encryption')?.algorithm === 'm.megolm.v1.aes-sha2', 'encrypted room')
  return status
})

await check('a new session keeps no call password', async () => {
  const [row] = await db
    .select({ sealed: tutoringSessions.e2eeKeyCiphertext })
    .from(tutoringSessions)
    .where(eq(tutoringSessions.id, callSessionId))
  assert(row && row.sealed === null, 'a password was stored')
  const list = await call('/api/sessions', { cookie: researcher })
  const listed = dataOf<{ id: string; e2eeEnabled: boolean }[]>(list.json)
  assert(listed.find(({ id }) => id === callSessionId)?.e2eeEnabled, 'listed as not encrypted')
  assert(!listed.find(({ id }) => id === ragSessionId)?.e2eeEnabled, 'an older one, as encrypted')
  return list.status
})

await check('entering the call requires a signed-in user (401)', async () => {
  const { status, json } = await call(`/api/sessions/${callSessionId}/call`, { method: 'POST' })
  assert(status === 401, `status ${status}`)
  expectEnvelopeError(json, 'UNAUTHORIZED')
  return status
})

await check('students cannot see who took part in the sessions (403)', async () => {
  const { status, json } = await call('/api/sessions/participants', { cookie: student })
  assert(status === 403, `status ${status}`)
  expectEnvelopeError(json, 'FORBIDDEN')
  return status
})

/** The SFU address Synapse advertises, which token requests must repeat. */
async function advertisedLivekitUrl(accessToken: string) {
  const response = await fetch(new URL('/_matrix/client/v1/rtc/transports', homeserverUrl), {
    headers: { authorization: `Bearer ${accessToken}` },
  })
  assert(response.status === 200, `transports status ${response.status}`)
  const { transports } = (await response.json()) as {
    transports: { type: string; url?: string }[]
  }
  const url = transports.find((transport) => transport.type === 'm.livekit')?.url
  assert(url, 'Synapse advertises an m.livekit transport')
  return url
}

/** Asks Synapse for a LiveKit token, a request it forwards to lk-jwt-service. */
async function homeserverCallToken(roomId: string, accessToken: string) {
  return fetch(new URL('/_matrix/client/v1/rtc/livekit/get_token', homeserverUrl), {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      server_name: botUserId.slice(botUserId.indexOf(':') + 1),
      url: await advertisedLivekitUrl(accessToken),
      room_id: roomId,
      slot_id: 'm.call#ROOM',
      member_id: crypto.randomUUID(),
    }),
  })
}

await check('only members of the call room get a LiveKit token', async () => {
  issuedAccessToken = (await enterCall(callSessionId, student)).accessToken
  const member = await homeserverCallToken(callRoomId, issuedAccessToken)
  assert(member.status === 200, `member: status ${member.status}`)
  const { accessToken } = await enterCall(audioOnlySessionId, researcher)
  const outsider = await homeserverCallToken(callRoomId, accessToken)
  assert(outsider.status === 403, `outsider: status ${outsider.status}`)
  return outsider.status
})

const livekitUrl = required('LIVEKIT_URL')
const dispatchClient = new AgentDispatchClient(
  livekitUrl.replace(/^ws/, 'http'),
  required('LIVEKIT_API_KEY'),
  required('LIVEKIT_API_SECRET')
)
const agentName = process.env.LIVEKIT_AGENT_NAME ?? 'monibot'
/** Joins a LiveKit room: signalling alone makes the token's holder a participant. */
async function connectLivekit(jwt: string) {
  const query = new URLSearchParams({ access_token: jwt, protocol: '15', sdk: 'js' })
  const socket = new WebSocket(`${livekitUrl}/rtc?${query}`)
  await new Promise<void>((resolve, reject) => {
    socket.onmessage = () => resolve()
    socket.onclose = () => reject(new Error('LiveKit refused the connection'))
  })
  return socket
}

async function sessionDispatches(roomName: string, sessionId: string) {
  const dispatches = await dispatchClient.listDispatch(roomName)
  return dispatches.filter(
    ({ agentName: name, metadata }) => name === agentName && metadata.includes(sessionId)
  )
}

async function until<T>(what: string, probe: () => Promise<T | undefined>): Promise<T> {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    const found = await probe()
    if (found !== undefined) return found
    await Bun.sleep(100)
  }
  throw new Error(`timed out waiting for ${what}`)
}

async function callSessionRow(sessionId: string) {
  const { json } = await call(`/api/sessions/${sessionId}`, {
    headers: { 'x-agent-secret': agentSecret },
  })
  return dataOf<{ status: string; startedAt: string | null; livekitRoomName: string }>(json)
}

await check('Synapse reaches this API', async () => {
  await asBot('/_matrix/client/v1/appservice/monibot/ping', 'POST', {})
  return 200
})

await check('ending a session closes the call room the API created', async () => {
  const { status } = await call(`/api/sessions/${callSessionId}/end`, {
    cookie: researcher,
    method: 'POST',
  })
  assert(status === 200, `end status ${status}`)
  // A user who left can still read the state as of leaving, so check the bot's joined rooms.
  const url = new URL('/_matrix/client/v3/joined_rooms', homeserverUrl)
  url.searchParams.set('user_id', botUserId)
  const response = await fetch(url, { headers: { authorization: `Bearer ${asToken}` } })
  const joined = ((await response.json()) as { joined_rooms?: string[] }).joined_rooms ?? []
  assert(!joined.includes(callRoomId), 'the bot is still in the room')
  return status
})

await check(
  'ending the session revokes the issued Matrix login and refuses new logins',
  async () => {
    const whoami = await matrixWhoamiStatus(issuedAccessToken)
    assert(whoami === 401, `the issued token still works (whoami ${whoami})`)
    const { status } = await call(`/api/sessions/${callSessionId}/call`, {
      cookie: student,
      method: 'POST',
    })
    assert(status === 409, `status ${status}`)
    return status
  }
)

interface AgentLogin {
  userId: string
  deviceId: string
  accessToken: string
  roomId: string
}

const agentCall = (sessionId: string, secret = agentSecret) =>
  call(`/api/sessions/${sessionId}/agent-call`, {
    method: 'POST',
    headers: { 'x-agent-secret': secret },
  })

async function agentLogin(sessionId: string) {
  const { status, json, response, text } = await agentCall(sessionId)
  assert(status === 200, `status ${status}: ${text}`)
  assert(response.headers.get('cache-control') === 'no-store', 'credentials must not be cached')
  return dataOf<AgentLogin>(json)
}

await check('only the worker gets a call login, and only for an encrypted call', async () => {
  const wrongSecret = await agentCall(ragSessionId, 'wrong-secret')
  assert(wrongSecret.status === 401, `wrong secret: ${wrongSecret.status}`)
  const asUser = await call(`/api/sessions/${ragSessionId}/agent-call`, {
    method: 'POST',
    cookie: researcher,
  })
  assert(asUser.status === 401, `researcher: ${asUser.status}`)
  const missing = await agentCall(crypto.randomUUID())
  assert(missing.status === 404, `missing session: ${missing.status}`)
  const [legacy] = await db
    .insert(tutoringSessions)
    .values({
      title: 'E2E sem criptografia',
      livekitRoomName: 'e2e-plain',
      matrixRoomId: '!sem-criptografia:monibot.test',
    })
    .returning()
  assert(legacy, 'row inserted')
  const unencrypted = await agentCall(legacy.id)
  await call(`/api/sessions/${legacy.id}/end`, { cookie: researcher, method: 'POST' })
  assert(unencrypted.status === 409, `unencrypted call: ${unencrypted.status}`)
  expectEnvelopeError(unencrypted.json, 'CONFLICT')
  return unencrypted.status
})

await check('each session has one working login of the shared call account', async () => {
  const account = callAccountUserId(botUserId)
  const register = await fetch(new URL('/_matrix/client/v3/register', homeserverUrl), {
    method: 'POST',
    headers: { authorization: `Bearer ${asToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      type: 'm.login.application_service',
      username: account.slice(1, account.indexOf(':')),
      inhibit_login: true,
    }),
  })
  const { errcode } = (await register.json()) as { errcode?: string }
  assert(register.status === 200 || errcode === 'M_USER_IN_USE', `register: ${errcode}`)

  const ids: string[] = []
  for (const title of ['E2E login A', 'E2E login B']) {
    const { json } = await call('/api/sessions', { cookie: researcher, body: { title } })
    ids.push(dataOf<{ id: string }>(json).id)
  }
  const [first = '', second = ''] = ids
  try {
    const other = await agentLogin(second)
    const old = await agentLogin(first)
    assert(old.userId === account, `account ${old.userId}`)
    // Synapse refuses this to the bot's own account, the reason for this one.
    const sync = await fetch(new URL('/_matrix/client/v3/sync', homeserverUrl), {
      headers: { authorization: `Bearer ${old.accessToken}` },
    })
    assert(sync.status === 200, `sync: ${sync.status}`)

    // Together, as when a dispatch is repeated: neither may remove the other's and leave none.
    const logins = await Promise.all([agentLogin(first), agentLogin(first)])
    const statuses = await Promise.all(
      logins.map(({ accessToken }) => matrixWhoamiStatus(accessToken))
    )
    assert(statuses.sort().join() === '200,401', `two at once: ${statuses}`)
    assert((await matrixWhoamiStatus(old.accessToken)) === 401, 'the older login still works')
    assert((await matrixWhoamiStatus(other.accessToken)) === 200, 'another session lost its login')

    await call(`/api/sessions/${first}/end`, { cookie: researcher, method: 'POST' })
    for (const { accessToken } of logins) {
      assert((await matrixWhoamiStatus(accessToken)) === 401, 'a login outlived its session')
    }
    assert((await matrixWhoamiStatus(other.accessToken)) === 200, 'ending took another login')
    const afterEnd = await agentCall(first)
    assert(afterEnd.status === 409, `after the end: ${afterEnd.status}`)
    expectEnvelopeError(afterEnd.json, 'CONFLICT')
    return afterEnd.status
  } finally {
    for (const id of ids)
      await call(`/api/sessions/${id}/end`, { cookie: researcher, method: 'POST' })
  }
})

const encryptedCall = { id: '', matrixRoomId: '' }
let encryptedStudent = { userId: '', deviceId: '', accessToken: '' }

const callAgentAgain = (sessionId: string, cookie?: string) =>
  call(`/api/sessions/${sessionId}/call/agent`, { cookie, method: 'POST' })

await check(
  'a session whose LLM was in the environment takes no call, and keeps its data',
  async () => {
    const { json } = await call('/api/sessions', {
      cookie: researcher,
      body: { title: 'E2E chave antiga' },
    })
    const { id } = dataOf<{ id: string }>(json)
    const formerV1 = pipelineConfigSchema.parse({
      ...(defaultPipeline?.config.schemaVersion === 2 ? {} : defaultPipeline?.config),
      ...inferenceConfig,
      embeddingModel: 'nomic',
      llmModel: 'grande',
      speechService: 'speaches',
      vadModel: 'silero',
      llmProvider: 'llm.example',
    })
    const asPipeline = (config: unknown) => ({
      pipeline: { versionId: crypto.randomUUID(), name: 'Antiga', version: 1, config },
      inferenceConfig: null,
    })
    const former = [
      asPipeline(formerV1),
      asPipeline({ llm: { connectionRevisionId: 'env-hosted-llm-16f0' }, schemaVersion: 2 }),
      { pipeline: null, inferenceConfig: { ...inferenceConfig, llmProvider: 'llm.example' } },
    ]
    try {
      for (const recorded of former) {
        const json = (value: unknown) => (value ? sql`${JSON.stringify(value)}::jsonb` : null)
        await db
          .update(tutoringSessions)
          .set({
            pipeline: json(recorded.pipeline),
            inferenceConfig: json(recorded.inferenceConfig),
          })
          .where(eq(tutoringSessions.id, id))
        const refused = [
          await call(`/api/sessions/${id}/call`, { cookie: student, method: 'POST' }),
          await callAgentAgain(id, student),
          await call(`/api/sessions/${id}`, { headers: { 'x-agent-secret': agentSecret } }),
        ]
        for (const { status, json } of refused) {
          assert(status === 409, `status ${status}`)
          expectEnvelopeError(json, 'SESSION_OUTDATED')
        }
        const open = await call('/api/sessions/open', { cookie: student })
        assert(open.status === 200 && !open.text.includes(id), 'listed as joinable')
        const all = await call('/api/sessions', { cookie: researcher })
        assert(all.text.includes(id), 'the researcher lost sight of it')
      }
      // Finding the call's room is the first thing done to call MoniBot.
      const [row] = await db.select().from(tutoringSessions).where(eq(tutoringSessions.id, id))
      assert(row?.callRoomAdopted === false, 'MoniBot was called into it anyway')
    } finally {
      const ended = await call(`/api/sessions/${id}/end`, { cookie: researcher, method: 'POST' })
      assert(ended.status === 200, `could not be ended: ${ended.status}`)
    }
    return 409
  }
)

await check('MoniBot is called once however many students enter an encrypted call', async () => {
  const { json } = await call('/api/sessions', {
    cookie: researcher,
    body: { title: 'E2E chamada criptografada' },
  })
  Object.assign(encryptedCall, dataOf<{ id: string; matrixRoomId: string }>(json))
  const entries = await Promise.all(
    [student, student, researcher].map((cookie) => enterCall(encryptedCall.id, cookie))
  )
  for (const entry of entries) {
    assert(!/password/i.test(JSON.stringify(entry)), 'an encrypted call has no password')
    assert(entry.userId.startsWith('@aluno-'), `student namespace, got ${entry.userId}`)
    const joined = await fetch(new URL('/_matrix/client/v3/joined_rooms', homeserverUrl), {
      headers: { authorization: `Bearer ${entry.accessToken}` },
    })
    const { joined_rooms: rooms } = (await joined.json()) as { joined_rooms: string[] }
    assert(rooms.includes(encryptedCall.matrixRoomId), 'the student is not in the call room')
    assert((await matrixWhoamiStatus(entry.accessToken)) === 200, 'two starts revoked each other')
  }
  assert(new Set(entries.map(({ deviceId }) => deviceId)).size === 3, 'two starts share a device')

  const session = await callSessionRow(encryptedCall.id)
  assert(session.status === 'scheduled', `nobody is in the call, but it is ${session.status}`)
  const dispatches = await sessionDispatches(session.livekitRoomName, encryptedCall.id)
  assert(dispatches.length === 1, `${dispatches.length} dispatches`)
  const { grant, ...metadata } = JSON.parse(dispatches[0]?.metadata ?? '')
  assert(
    isDeepStrictEqual(metadata, {
      sessionId: encryptedCall.id,
      callAccountUserId: callAccountUserId(botUserId),
    }),
    `metadata ${Object.keys(metadata)}`
  )
  assert(canAddConnections === (grant !== undefined), 'a grant goes with stored credentials')

  // LiveKit drops a job no worker took; the page is still waiting, with no student in the call.
  const page = await openSessionEvents(encryptedCall.id)
  await dispatchClient.deleteDispatch(dispatches[0]?.id ?? '', session.livekitRoomName)
  await until('another dispatch for whoever waits', async () => {
    const [dispatch] = await sessionDispatches(session.livekitRoomName, encryptedCall.id)
    return dispatch?.id
  })
  page.disconnect()

  // A reload: the page before it no longer exists, and neither may its device.
  encryptedStudent = await enterCall(encryptedCall.id, student)
  assert((await matrixWhoamiStatus(encryptedStudent.accessToken)) === 200, 'the new login works')
  const [first, second, other] = await Promise.all(
    entries.map(({ accessToken }) => matrixWhoamiStatus(accessToken))
  )
  assert(first === 401 && second === 401, `the earlier logins: ${first}, ${second}`)
  assert(other === 200, 'a reload revoked the login of someone else')
  return 200
})

if (canAddConnections) {
  await check('only the worker sent to a session gets its credentials, and no others', async () => {
    const { connections } = await listConnections()
    const environment = (name: string) =>
      connections.find(({ id }) => id === name)?.revisionId ?? ''
    const add = async (name: string, credential: string) => {
      const added = dataOf<E2EConnection>(
        (
          await call('/api/connections', {
            cookie: researcher,
            body: { ...NEW_CONNECTION, name, credential },
          })
        ).json
      )
      createdConnectionIds.push(added.id)
      return added
    }
    const used = await add('E2E usada', 'sk-e2e-usada')
    const unused = await add('E2E sem uso', 'sk-e2e-sem-uso')
    const speech = { adapterId: 'speaches', connectionRevisionId: environment('env-speaches') }
    const { indexedEmbeddingModel } = dataOf<{ indexedEmbeddingModel: string }>(
      (await call('/api/pipelines/catalog', { cookie: researcher })).json
    )
    const config = pipelineConfigV2Schema.parse({
      schemaVersion: 2,
      vad: { adapterId: 'silero' },
      stt: { ...speech, model: 'whisper', language: 'pt', mode: 'batch' },
      retrieval: {
        embeddings: {
          adapterId: 'ollama',
          connectionRevisionId: environment('env-ollama'),
          model: indexedEmbeddingModel,
        },
        topK: 4,
        minScore: 0.35,
      },
      llm: {
        adapterId: 'openai-compatible',
        connectionRevisionId: used.revisionId,
        model: 'e2e-model',
        temperature: 0.4,
        reasoningEffort: null,
      },
      tts: { ...speech, model: 'piper', voice: 'faber' },
    })
    const snapshot = { versionId: crypto.randomUUID(), name: 'E2E v2', version: 1, config }
    const setPipeline = (value: unknown) =>
      db
        .update(tutoringSessions)
        .set({
          pipeline: value ? sql`${JSON.stringify(value)}::jsonb` : null,
          inferenceConfig: null,
        })
        .where(eq(tutoringSessions.id, encryptedCall.id))

    const session = await callSessionRow(encryptedCall.id)
    const [dispatch] = await sessionDispatches(session.livekitRoomName, encryptedCall.id)
    const grant = agentDispatchMetadataSchema.parse(JSON.parse(dispatch?.metadata ?? '{}')).grant
    assert(grant, 'the dispatch has no grant')
    const ask = (id: string, body: unknown, headers = { 'x-agent-secret': agentSecret }) =>
      call(`/api/sessions/${id}/connections`, { body, headers })

    await setPipeline(snapshot)
    try {
      const allowed = await ask(encryptedCall.id, { grant })
      const opened = dataOf<{ connections: { revisionId: string; credential: string }[] }>(
        allowed.json
      ).connections
      assert(opened.length === 1, `${opened.length} connections for one managed stage`)
      assert(opened[0]?.revisionId === used.revisionId, 'another connection was opened')
      assert(opened[0].credential === 'sk-e2e-usada', 'the credential did not open')
      assert(!allowed.text.includes(unused.revisionId), 'an unused connection was opened')
      const cache = allowed.response.headers.get('cache-control')
      assert(cache === 'no-store', `cache-control ${cache}`)

      const withoutSecret = await call(`/api/sessions/${encryptedCall.id}/connections`, {
        body: { grant },
        cookie: researcher,
      })
      assert(withoutSecret.status === 401, `without the secret: ${withoutSecret.status}`)
      const secretAlone = await ask(encryptedCall.id, {})
      assert(secretAlone.status === 400, `without a grant: ${secretAlone.status}`)
      const otherSession = await ask(ragSessionId, { grant })
      assert(otherSession.status === 403, `for another session: ${otherSession.status}`)
      const forged = await ask(encryptedCall.id, { grant: `${grant.slice(0, -4)}AAAA` })
      assert(forged.status === 403, `with a forged grant: ${forged.status}`)

      const asAgent = { headers: { 'x-agent-secret': agentSecret } }
      const read = await call(`/api/sessions/${encryptedCall.id}`, asAgent)
      assert(read.status === 200, `the worker reads a v2 session: ${read.status}`)
      const report = (body: object) =>
        call(`/api/sessions/${encryptedCall.id}/inference-config`, { ...asAgent, body })
      const { topK, minScore } = config.retrieval
      const { llm } = config
      const ran = (changes: object = {}) => ({
        codeVersion: 'abc1234',
        agentsVersion: '1.9.3',
        promptVersion: 'e2e',
        preemptiveGeneration: false,
        config: { ...config, retrieval: { topK, minScore }, ...changes },
      })
      const flat = await report(inferenceConfig)
      assert(flat.status === 409, `a v1 report for a v2 session: ${flat.status}`)
      const drifted = await report(ran({ llm: { ...llm, temperature: 0.5 } }))
      assert(drifted.status === 409, `another temperature: ${drifted.status}`)
      assert(drifted.text.includes('llm.temperature'), 'the refusal does not name the setting')
      const [first, again] = [await report(ran()), await report(ran())]
      assert(first.status === 200 && again.status === 200, `${first.status}, ${again.status}`)
      const [participant] = await db
        .insert(sessionParticipants)
        .values({ sessionId: encryptedCall.id, joinedAt: new Date() })
        .returning({ id: sessionParticipants.id })
      assert(participant, 'the participant was not inserted')
      const participants = `/api/evaluations/export?dataset=participants&format=json&sessionId=${encryptedCall.id}`
      const [row] = dataOf<Record<string, unknown>[]>(
        (await call(participants, { cookie: researcher })).json
      )
      await db.delete(sessionParticipants).where(eq(sessionParticipants.id, participant.id))
      assert(row, 'the session has no exported row')
      const provider = new URL(NEW_CONNECTION.endpoint).host
      const exported = {
        configVersion: 2,
        llmProvider: provider,
        llmConnection: used.revisionId,
        sttModel: 'whisper',
        ttsVoice: 'faber',
        embeddingModel: indexedEmbeddingModel,
      }
      for (const [column, value] of Object.entries(exported)) {
        assert(row[column] === value, `exported ${column}: ${row[column]}`)
      }

      const enable = (enabled: boolean) =>
        call(`/api/connections/${used.id}`, {
          method: 'PUT',
          cookie: researcher,
          body: { enabled },
        })
      await enable(false)
      const disabled = await ask(encryptedCall.id, { grant })
      assert(disabled.status === 409, `disabled: ${disabled.status}`)
      assert(!disabled.text.includes('sk-e2e'), 'a credential came with the refusal')
      await enable(true)
      return allowed.status
    } finally {
      await setPipeline(null)
    }
  })
}

await check('the room of an encrypted call is the one its students are sent to', async () => {
  const response = await homeserverCallToken(
    encryptedCall.matrixRoomId,
    encryptedStudent.accessToken
  )
  const { jwt } = (await response.json()) as { jwt: string }
  const claims = JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString()) as {
    video: { room: string }
  }
  const { livekitRoomName } = await callSessionRow(encryptedCall.id)
  assert(claims.video.room === livekitRoomName, 'MoniBot was sent to another room')
  return response.status
})

await check(
  'only a signed-in user calls MoniBot again, and only to an encrypted call',
  async () => {
    const anonymous = await callAgentAgain(encryptedCall.id)
    assert(anonymous.status === 401, `anonymous: ${anonymous.status}`)
    const sharedPassword = await callAgentAgain(ragSessionId, student)
    assert(sharedPassword.status === 409, `shared password: ${sharedPassword.status}`)
    expectEnvelopeError(sharedPassword.json, 'CONFLICT')
    return sharedPassword.status
  }
)

await check(
  'calling MoniBot again leaves alone one who is there and replaces one who left',
  async () => {
    const { livekitRoomName: room } = await callSessionRow(encryptedCall.id)
    const callAgain = async () => {
      const { status, json } = await callAgentAgain(encryptedCall.id, student)
      assert(status === 200, `status ${status}`)
      return dataOf<{ outcome: string }>(json).outcome
    }
    const presence = async (state: string) => {
      const { json } = await call(`/api/sessions/${encryptedCall.id}/agent-presence`, {
        headers: { 'x-agent-secret': agentSecret },
        body: { state },
      })
      const { present } = dataOf<{ present: boolean }>(json)
      assert(present === (state !== 'left'), `${state}: present ${present}`)
    }
    const dispatchIds = async () =>
      (await sessionDispatches(room, encryptedCall.id)).map(({ id }) => id).join()

    const before = await dispatchIds()
    assert((await callAgain()) === 'called', 'on his way')
    assert((await dispatchIds()) === before, 'a second agent while the first is on his way')

    const token = new AccessToken(required('LIVEKIT_API_KEY'), required('LIVEKIT_API_SECRET'), {
      identity: `e2e-agent-${crypto.randomUUID()}`,
    })
    token.kind = 'agent'
    token.addGrant({ roomJoin: true, room, agent: true })
    const agent = await connectLivekit(await token.toJwt())
    const page = await openSessionEvents(encryptedCall.id)
    const nobody = { status: 'scheduled' as const, studentJoinedAt: null, agentState: null }
    await page.expectNext({ type: 'snapshot', data: { ...nobody, agentPresent: false } })
    await presence('joined')
    await page.expectNext({ type: 'agent-presence', data: { present: true } })
    const answers = await Promise.all([callAgain(), callAgain()])
    assert(answers.join() === 'already_in_call,already_in_call', `answers ${answers}`)
    assert((await dispatchIds()) === before, 'a MoniBot in the call was dispatched again')

    // His worker dies: without its dispatch, only another one brings him back.
    agent.close()
    await dispatchClient.deleteDispatch(before, room)
    await until('the page to hear that he is gone', async () =>
      (await callAgain()) === 'called' ? true : undefined
    )
    await page.expectNext({ type: 'agent-presence', data: { present: false } })
    page.disconnect()
    const after = await sessionDispatches(room, encryptedCall.id)
    assert(after.length === 1 && after[0]?.id !== before, `${after.length} dispatches`)
    return 200
  }
)

await check('the worker reports the student of an encrypted call, recorded once', async () => {
  const joinedAt = new Date(Date.now() - 45_000).toISOString()
  const arrival = { matrixUserId: encryptedStudent.userId, joinedAt }
  const wrongSecret = await reportArrival(encryptedCall.id, arrival, 'wrong-secret')
  assert(wrongSecret.status === 401, `wrong secret: ${wrongSecret.status}`)
  const sharedPassword = await reportArrival(ragSessionId, arrival)
  assert(sharedPassword.status === 409, `shared password: ${sharedPassword.status}`)
  const invalid = await reportArrival(encryptedCall.id, { ...arrival, joinedAt: 'ontem' })
  assert(invalid.status === 400, `invalid time: ${invalid.status}`)

  const report = async (body: object) => {
    const { status, json, text } = await reportArrival(encryptedCall.id, body)
    assert(status === 200, `status ${status}: ${text}`)
    return dataOf<{ recorded: boolean }>(json).recorded
  }
  const own = await report({ ...arrival, matrixUserId: callAccountUserId(botUserId) })
  assert(!own, 'MoniBot counted as a student')
  assert((await callSessionRow(encryptedCall.id)).status === 'scheduled', 'nobody arrived yet')

  assert(await report(arrival), 'recorded')
  // His presence sent again to a new MoniBot has another time.
  assert(await report({ ...arrival, joinedAt: new Date().toISOString() }), 'a repeat is fine')
  const session = await callSessionRow(encryptedCall.id)
  assert(session.status === 'active', `session ${session.status}`)
  assert(session.startedAt === joinedAt, `started at ${session.startedAt}`)
  const { json } = await call('/api/sessions/participants', { cookie: researcher })
  const joined = dataOf<Participant[]>(json).filter((row) => row.sessionId === encryptedCall.id)
  assert(joined.length === 1 && joined[0]?.joinedAt === joinedAt, JSON.stringify(joined))
  return 200
})

await check('an encrypted call that ended takes back every login and refuses calls', async () => {
  const other = await enterCall(encryptedCall.id, researcher)
  await call(`/api/sessions/${encryptedCall.id}/end`, { cookie: researcher, method: 'POST' })
  for (const { accessToken } of [encryptedStudent, other]) {
    assert((await matrixWhoamiStatus(accessToken)) === 401, 'a login outlived its session')
  }
  const again = await callAgentAgain(encryptedCall.id, student)
  assert(again.status === 409, `calling again: ${again.status}`)
  const late = await reportArrival(encryptedCall.id, {
    matrixUserId: encryptedStudent.userId,
    joinedAt: new Date().toISOString(),
  })
  assert(late.status === 409, `late arrival: ${late.status}`)
  return late.status
})

await check('ending an older session erases its password and takes back its login', async () => {
  const { status } = await call(`/api/sessions/${ragSessionId}/end`, {
    cookie: researcher,
    method: 'POST',
  })
  assert(status === 200, `status ${status}`)
  const [row] = await db
    .select({ sealed: tutoringSessions.e2eeKeyCiphertext })
    .from(tutoringSessions)
    .where(eq(tutoringSessions.id, ragSessionId))
  assert(row && row.sealed === null, 'the password outlived the session')
  assert((await matrixWhoamiStatus(olderCallToken)) === 401, 'its login still works')
  return status
})

await check('researcher ends a session', async () => {
  const { status, json } = await call(`/api/sessions/${audioOnlySessionId}/end`, {
    cookie: researcher,
    method: 'POST',
  })
  assert(status === 200, `status ${status}`)
  assert(dataOf<{ status: string }>(json).status === 'ended', 'ended')
  return status
})

// Left open, the web app would list the fixtures as joinable. Ended even when checks above failed.
for (const id of [
  ragSessionId,
  audioOnlySessionId,
  callSessionId,
  legacySessionId,
  encryptedCall.id,
].filter(Boolean)) {
  const { status } = await call(`/api/sessions/${id}/end`, { cookie: researcher, method: 'POST' })
  if (status !== 200) logger.warn('Could not end an e2e fixture session', { sessionId: id, status })
}

// The fixture document would otherwise compete with the course material in every RAG retrieval.
for (const id of createdDocumentIds) {
  const { status } = await call(`/api/knowledge/documents/${id}`, {
    cookie: researcher,
    method: 'DELETE',
  })
  if (status !== 200)
    logger.warn('Could not delete an e2e fixture document', { documentId: id, status })
}

// Only what this run added: the installation may have pipelines and connections of its own.
if (createdPipelineIds.length > 0) {
  const versionIds = db
    .select({ id: pipelineVersions.id })
    .from(pipelineVersions)
    .where(inArray(pipelineVersions.pipelineKey, createdPipelineIds))
  // Their sessions keep the copy, which is all they need.
  await db
    .update(tutoringSessions)
    .set({ pipelineVersionId: null })
    .where(inArray(tutoringSessions.pipelineVersionId, versionIds))
  await db.delete(pipelines).where(inArray(pipelines.id, createdPipelineIds))
  await db.delete(pipelineVersions).where(inArray(pipelineVersions.pipelineKey, createdPipelineIds))
  // Only if a check stopped before giving the default back.
  if (previousDefault) {
    await db.update(pipelines).set({ isDefault: true }).where(eq(pipelines.id, previousDefault.id))
  }
}
if (createdConnectionIds.length > 0) {
  const revisions = db
    .select({ id: connectionRevisions.id })
    .from(connectionRevisions)
    .where(inArray(connectionRevisions.connectionId, createdConnectionIds))
  await db.delete(connectionCredentials).where(inArray(connectionCredentials.revisionId, revisions))
  await db
    .delete(connectionRevisions)
    .where(inArray(connectionRevisions.connectionId, createdConnectionIds))
  await db.delete(connections).where(inArray(connections.id, createdConnectionIds))
}

await db.$client.end()

const failed = results.filter((result) => !result.ok)
const report = { baseUrl, passed: results.length - failed.length, failed: failed.length, results }
if (process.env.E2E_REPORT_PATH)
  await Bun.write(process.env.E2E_REPORT_PATH, JSON.stringify(report, null, 2))
logger.info('E2E finished', { passed: report.passed, failed: report.failed })
process.exit(failed.length === 0 ? 0 : 1)
