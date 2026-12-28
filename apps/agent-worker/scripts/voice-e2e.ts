/**
 * End-to-end check of one spoken tutoring turn: a scripted student joins the session's call
 * through the real API, speaks a question synthesized by the deployment's own Piper voice, and
 * the run asserts the agent's state transitions, the avatar condition and the persisted telemetry.
 *
 * The student joins like the page and Element Call do: call credentials from the API, which calls
 * MoniBot, a Matrix client with encryption that enters the room once he is there, the LiveKit address
 * and token from the homeserver, and a media key of their own. That client is the worker's
 * (`createMatrixCall`), so both ends share its code: only a browser checks it against Element Call.
 *
 * Usage: bun --env-file=../../.env scripts/voice-e2e.ts <sessionId>
 * Env: WEB_ORIGIN (API reached through the web proxy), SPEACHES_BASE_URL, TTS_MODEL,
 * E2E_STUDENT_EMAIL/E2E_STUDENT_PASSWORD, E2E_RESEARCHER_EMAIL/E2E_RESEARCHER_PASSWORD,
 * E2E_QUESTION (optional), E2E_REPORT_PATH (optional JSON report). Needs everything `bun run up` starts.
 */
import {
  AudioFrame,
  AudioSource,
  EncryptionType,
  LocalAudioTrack,
  ParticipantKind,
  Room,
  RoomEvent,
  TrackKind,
  TrackPublishOptions,
  TrackSource,
} from '@livekit/rtc-node'
import { createLogger } from '@monibot/logger'
import {
  type AgentStateEvent,
  type AnswerEnding,
  agentStateEventSchema,
  type SessionPipeline,
  sessionEventSchemas,
  sttModeOf,
  studentCallCredentialsSchema,
  TUTOR_TEMPERATURE,
} from '@monibot/types'
import { encryptRoomData, perParticipantE2eeOptions } from '../src/e2ee'
import { createMatrixCall } from '../src/matrix-call'
import { applyMediaKeys } from '../src/media-keys'
import { AgentPresence } from './agent-presence'

const logger = createLogger('VoiceE2E')

const required = (name: string) => {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is required`)
  return value
}

const sessionId = process.argv[2] ?? required('E2E_SESSION_ID')
const origin = process.env.WEB_ORIGIN ?? 'http://localhost:3000'
const speaches = process.env.SPEACHES_BASE_URL ?? 'http://localhost:8000'
const ttsModel = process.env.TTS_MODEL ?? 'speaches-ai/piper-pt_BR-faber-medium'
const question = process.env.E2E_QUESTION ?? 'Professor, por que o meu laço while nunca termina?'
const TURN_TIMEOUT_MS = 120_000
/** An agent already in the room (student rejoining) does not greet again. */
const GREETING_GRACE_MS = 8_000
const HEARD_BEFORE_LEAVING_MS = 2_500
const CALL_SLOT_ID = 'm.call#ROOM'
/** The page waits as long for MoniBot before it offers to call him again. */
const AGENT_ARRIVAL_TIMEOUT_MS = 20_000

async function signIn(email: string, password: string): Promise<string> {
  const response = await fetch(`${origin}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ email, password }),
  })
  if (!response.ok) throw new Error(`sign-in failed for ${email}: ${response.status}`)
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ')
}

async function apiJson(
  path: string,
  cookie: string,
  init: { method?: string; body?: unknown } = {}
) {
  const response = await fetch(`${origin}${path}`, {
    method: init.method ?? 'GET',
    headers: { 'content-type': 'application/json', origin, cookie },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const body = (await response.json()) as { success: boolean; data?: unknown; error?: unknown }
  if (!body.success) throw new Error(`${path} failed: ${JSON.stringify(body.error)}`)
  return body.data
}

/** 16-bit mono PCM samples of the question, synthesized by the same TTS the agent uses. */
async function synthesizeQuestion(): Promise<{ samples: Int16Array; rate: number }> {
  const response = await fetch(`${speaches}/v1/audio/speech`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: ttsModel,
      voice: 'default',
      input: question,
      response_format: 'wav',
    }),
  })
  if (!response.ok) throw new Error(`TTS failed: ${response.status}`)
  const wav = new DataView(await response.arrayBuffer())
  const rate = wav.getUint32(24, true)
  return { samples: new Int16Array(wav.buffer.slice(44)), rate }
}

const studentCookie = await signIn(required('E2E_STUDENT_EMAIL'), required('E2E_STUDENT_PASSWORD'))
const researcherCookie = await signIn(
  required('E2E_RESEARCHER_EMAIL'),
  required('E2E_RESEARCHER_PASSWORD')
)
const session = (
  (await apiJson('/api/sessions', researcherCookie)) as {
    id: string
    ragEnabled: boolean
    avatarEnabled: boolean
    pipeline: SessionPipeline | null
  }[]
).find(({ id }) => id === sessionId)
if (!session) throw new Error(`Session ${sessionId} not found`)
const isLive = sttModeOf(session.pipeline) === 'streaming'

const { samples, rate } = await synthesizeQuestion()
// Some Piper voices are 22 050 Hz, where 10 ms is not a whole number of samples.
const frameSize = Math.floor(rate / 100)

const events: AgentStateEvent[] = []
function recordEvent(json: string) {
  const parsed = agentStateEventSchema.safeParse(JSON.parse(json))
  if (!parsed.success) return
  events.push(parsed.data)
  logger.info(`agent state: ${parsed.data.state}`)
}

/** How many times each speech grew before its final text. */
const speechUpdates = new Map<string, number>()
function noteSpeech(json: string) {
  const { speechId } = sessionEventSchemas['agent-speech'].parse(JSON.parse(json))
  speechUpdates.set(speechId, (speechUpdates.get(speechId) ?? 0) + 1)
}

/** The student's words before the end of the first question, as the page got them. */
const studentWords: string[] = []
function noteStudentSpeech(json: string) {
  const { text } = sessionEventSchemas['student-speech'].parse(JSON.parse(json))
  if (!events.some(({ studentTranscript }) => studentTranscript)) studentWords.push(text)
}

/** The page lets the student in once MoniBot is in the call. */
const agentPresence = new AgentPresence()
function noteAgentPresence(event: 'agent-presence' | 'snapshot', json: string) {
  const data: unknown = JSON.parse(json)
  agentPresence.update(
    event === 'snapshot'
      ? sessionEventSchemas.snapshot.parse(data).agentPresent
      : sessionEventSchemas['agent-presence'].parse(data).present
  )
}

/** Follows the session's event stream, as the page that embeds Element Call does. */
async function followSessionEvents(signal: AbortSignal): Promise<void> {
  const response = await fetch(`${origin}/api/sessions/${sessionId}/events`, {
    headers: { cookie: studentCookie },
    signal,
  })
  if (!response.ok || !response.body) throw new Error(`session events failed: ${response.status}`)
  let buffer = ''
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    const messages = (buffer + chunk).split('\n\n')
    buffer = messages.pop() ?? ''
    for (const message of messages) {
      const lines = message.split('\n')
      const event = lines.find((line) => line.startsWith('event: '))?.slice('event: '.length)
      const data = lines.find((line) => line.startsWith('data: '))?.slice('data: '.length)
      if (!data) continue
      if (event === 'agent-state') recordEvent(data)
      if (event === 'agent-speech') noteSpeech(data)
      if (event === 'student-speech') noteStudentSpeech(data)
      if (event === 'agent-presence' || event === 'snapshot') noteAgentPresence(event, data)
    }
  }
}

const room = new Room()
// Anything the LiveKit server could read: the page gets the agent's events from the API instead.
let readableDataPackets = 0
room.on(RoomEvent.DataReceived, (_payload, _participant, _kind, _topic, encryption) => {
  if (encryption !== EncryptionType.GCM) readableDataPackets += 1
})

const credentials = studentCallCredentialsSchema.parse(
  await apiJson(`/api/sessions/${sessionId}/call`, studentCookie, { method: 'POST' })
)

// Only now, as the page does: asking for the credentials is what makes the API forget a MoniBot whose
// worker died. The stream starts with the current state, so one who has already come is not missed.
const eventStream = new AbortController()
followSessionEvents(eventStream.signal).catch((error: unknown) => {
  if (!eventStream.signal.aborted) logger.error('session event stream failed', { error })
})

const matrixApi = async (path: string, body?: unknown) => {
  const response = await fetch(new URL(path, credentials.homeserverUrl), {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      authorization: `Bearer ${credentials.accessToken}`,
      'content-type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`Matrix ${path} failed: ${response.status}`)
  return response.json() as Promise<unknown>
}
const { transports } = (await matrixApi('/_matrix/client/v1/rtc/transports')) as {
  transports: { type: string; url?: string }[]
}
const livekitUrl = transports.find((transport) => transport.type === 'm.livekit')?.url
if (!livekitUrl) throw new Error('The homeserver advertises no m.livekit transport')

const memberId = crypto.randomUUID()
/** Whose media keys arrived, by LiveKit identity. */
const keyOwners = new Set<string>()
const call = createMatrixCall({
  credentials,
  memberId,
  transport: { type: 'm.livekit', url: livekitUrl },
  onParticipantJoined: () => {},
  onParticipantLeft: () => {},
  onMediaKey: (mediaKey) => {
    keyOwners.add(mediaKey.participantIdentity)
    applyKey(mediaKey)
  },
  onFailed: (error) => logger.error('the student lost the Matrix side of the call', { error }),
})
const applyKey = applyMediaKeys(room, call.livekitIdentity)
encryptRoomData(room)

await agentPresence.arrival(AGENT_ARRIVAL_TIMEOUT_MS)
await call.start()
const { jwt } = (await matrixApi('/_matrix/client/v1/rtc/livekit/get_token', {
  server_name: credentials.userId.slice(credentials.userId.indexOf(':') + 1),
  url: livekitUrl,
  room_id: credentials.roomId,
  slot_id: CALL_SLOT_ID,
  member_id: memberId,
})) as { jwt: string }

const startedAt = Date.now()
await room.connect(livekitUrl, jwt, {
  autoSubscribe: true,
  dynacast: false,
  e2ee: perParticipantE2eeOptions(),
})
const source = new AudioSource(rate, 1)
const publishOptions = new TrackPublishOptions()
publishOptions.source = TrackSource.SOURCE_MICROPHONE
await room.localParticipant?.publishTrack(
  LocalAudioTrack.createAudioTrack('microphone', source),
  publishOptions
)
await call.join()

const responses = () => events.filter((event) => event.agentResponse)
const agentPresent = () =>
  [...room.remoteParticipants.values()].some(
    (participant) => participant.kind === ParticipantKind.AGENT
  )
const agentHasVideo = () =>
  [...room.remoteParticipants.values()].some(
    (participant) =>
      participant.kind === ParticipantKind.AGENT &&
      [...participant.trackPublications.values()].some(
        (publication) => publication.kind === TrackKind.KIND_VIDEO
      )
  )
let agentVideoSeen = false
const silence = new Int16Array(frameSize)
let agentSeenAt: number | undefined
let spoke = false
let responsesBeforeQuestion = 0

async function ask(): Promise<void> {
  logger.info('speaking the question')
  for (let i = 0; i + frameSize <= samples.length; i += frameSize) {
    await source.captureFrame(new AudioFrame(samples.slice(i, i + frameSize), rate, 1, frameSize))
  }
}

/** Keeps the microphone open, silent, until the condition holds or the time is over. */
async function listenUntil(done: () => boolean, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!done() && Date.now() < deadline)
    await source.captureFrame(new AudioFrame(silence, rate, 1, frameSize))
}

// Real-time pacing: captureFrame resolves as the source consumes each 10 ms frame, and the
// trailing silence lets the VAD detect the end of speech.
while (
  Date.now() - startedAt < TURN_TIMEOUT_MS &&
  !(spoke && responses().length > responsesBeforeQuestion)
) {
  if (agentSeenAt === undefined && agentPresent()) agentSeenAt = Date.now()
  if (agentHasVideo()) agentVideoSeen = true
  const greeted = responses().length > 0
  const graceOver = agentSeenAt !== undefined && Date.now() - agentSeenAt > GREETING_GRACE_MS
  if (
    !spoke &&
    agentSeenAt !== undefined &&
    events.at(-1)?.state !== 'speaking' &&
    (greeted || graceOver)
  ) {
    responsesBeforeQuestion = responses().length
    await ask()
    spoke = true
  } else {
    await source.captureFrame(new AudioFrame(silence, rate, 1, frameSize))
  }
}
const answer = responses()[responsesBeforeQuestion]

// The same question again, leaving while the answer plays.
const eventsBeforeLeaving = events.length
const responsesBeforeLeaving = responses().length
await ask()
await listenUntil(
  () => events.slice(eventsBeforeLeaving).some((event) => event.state === 'speaking'),
  TURN_TIMEOUT_MS
)
await listenUntil(() => false, HEARD_BEFORE_LEAVING_MS)
const answerPlayingAtLeave = events.at(-1)?.state === 'speaking'
const leftAt = Date.now()
await room.disconnect()
await call.stop()
while (responses().length === responsesBeforeLeaving && Date.now() - leftAt < 30_000)
  await new Promise((resolve) => setTimeout(resolve, 50))
const stoppedAfterMs = Date.now() - leftAt
const cutAnswer = responses()[responsesBeforeLeaving]
eventStream.abort()

const states = events.map((event) => event.state)
const studentEvent = events.find((event) => event.studentTranscript)
await new Promise((resolve) => setTimeout(resolve, 1_000))
const interactions = (await apiJson(
  '/api/evaluations/export?dataset=interactions&format=json',
  researcherCookie
)) as {
  sessionId: string
  turnId: string | null
  agentResponse: string
  answerEnding: AnswerEnding | null
  sttModel: string | null
  temperature: number | null
  ragLatencyMs: number
  retrievedChunkCount: number
  sttLatencyMs: number | null
  sttFirstPartialMs: number | null
  sttFinalizationMs: number | null
  llmTtftMs: number
  llmTotalLatencyMs: number
  ttsLatencyMs: number
  totalE2eLatencyMs: number
}[]
const rowOf = (event: AgentStateEvent | undefined) =>
  interactions.find(
    (item) => item.sessionId === sessionId && event?.turnId && item.turnId === event.turnId
  )
const row = rowOf(studentEvent)
const cutRow = rowOf(cutAnswer)

const participants = (await apiJson('/api/sessions/participants', researcherCookie)) as {
  sessionId: string
  userId: string | null
  joinedAt: string
}[]
const joined = participants.filter((item) => item.sessionId === sessionId)

const checks = [
  { name: 'agent was present in the room', ok: agentSeenAt !== undefined },
  {
    name: 'each participant has their own media key',
    ok: keyOwners.has(call.livekitIdentity) && keyOwners.size === 2,
  },
  {
    name: session.avatarEnabled
      ? 'avatar condition: the agent published its face as video'
      : 'audio-only condition: no agent video',
    ok: agentVideoSeen === session.avatarEnabled,
  },
  {
    name: 'the student is recorded as the only participant',
    ok: joined.length === 1 && Boolean(joined[0]?.userId),
  },
  { name: 'agent heard the student (listening)', ok: states.includes('listening') },
  { name: 'student speech was transcribed', ok: Boolean(studentEvent?.studentTranscript) },
  {
    name: session.ragEnabled
      ? 'RAG condition retrieved material (searching_rag)'
      : 'LLM-only condition skipped retrieval',
    ok: session.ragEnabled === states.includes('searching_rag'),
  },
  { name: 'no agent data readable on the LiveKit data channel', ok: readableDataPackets === 0 },
  { name: 'agent spoke an answer', ok: Boolean(answer?.agentResponse) },
  {
    name: 'the answer reached the page while it was spoken',
    ok: (speechUpdates.get(answer?.speechId ?? '') ?? 0) > 1,
  },
  {
    name: 'telemetry row persisted under the id its events carry, heard in full',
    ok: row?.answerEnding === 'complete',
  },
  {
    name: 'telemetry respects the experimental condition',
    ok:
      Boolean(row) &&
      (session.ragEnabled
        ? (row?.ragLatencyMs ?? -1) >= 0
        : row?.ragLatencyMs === 0 && row.retrievedChunkCount === 0),
  },
  {
    name: isLive
      ? `the student's words reached the page while they spoke (${studentWords.length} times)`
      : 'the question came whole, after the speech',
    ok: isLive ? studentWords.some(Boolean) : studentWords.length === 0,
  },
  ...(isLive
    ? [
        {
          name: "the place of the student's words showed before the first one",
          ok: studentWords[0] === '',
        },
      ]
    : []),
  {
    name: 'the transcription is measured by its own mode',
    ok: isLive
      ? row?.sttLatencyMs === null &&
        (row.sttFirstPartialMs ?? 0) > 0 &&
        (row.sttFinalizationMs ?? 0) > 0 &&
        (row.sttFinalizationMs ?? 0) <= row.totalE2eLatencyMs
      : (row?.sttLatencyMs ?? 0) > 0 && row?.sttFinalizationMs === null,
  },
  {
    name: 'session records what it was answered with',
    ok: Boolean(row?.sttModel) && row?.temperature === TUTOR_TEMPERATURE,
  },
  {
    name: `agent stopped talking when the student left (${stoppedAfterMs} ms)`,
    ok: answerPlayingAtLeave && Boolean(cutAnswer) && stoppedAfterMs < 2_000,
  },
  {
    name: 'that turn is recorded with only the part played',
    ok:
      cutRow?.answerEnding === 'student_left' && cutRow.agentResponse === cutAnswer?.agentResponse,
  },
]
const report = {
  sessionId,
  ragEnabled: session.ragEnabled,
  avatarEnabled: session.avatarEnabled,
  question,
  transcript: studentEvent?.studentTranscript ?? null,
  answer: answer?.agentResponse ?? null,
  states,
  telemetry: row ?? null,
  checks,
  passed: checks.every((check) => check.ok),
}
for (const check of checks)
  logger[check.ok ? 'info' : 'error'](`${check.ok ? 'PASS' : 'FAIL'} ${check.name}`)
if (row) logger.info('telemetry', { ...row })
if (process.env.E2E_REPORT_PATH)
  await Bun.write(process.env.E2E_REPORT_PATH, JSON.stringify(report, null, 2))
process.exit(report.passed ? 0 : 1)
