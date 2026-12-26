/**
 * End-to-end check of the call's encryption against a real LiveKit, which no unit test can give:
 * the keys are applied by LiveKit's native library, and a mistake there gives silence or lost
 * data, never an error. Run it after changing the SDK, its patch or `src/media-keys.ts`.
 *
 * Every participant speaks a tone of their own and sends numbered data, and the run asserts who
 * recognises whom: with a key per participant, across a key change and a reconnection, and with
 * the shared password. Someone without keys must recognise only the participant who does not
 * encrypt, which shows that they do receive the call.
 *
 * Usage: bun --env-file=../../.env scripts/media-keys-e2e.ts
 * Env: LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET. Needs only LiveKit; takes about 40 s.
 */
import { createHmac } from 'node:crypto'
import {
  AudioFrame,
  AudioSource,
  AudioStream,
  type E2EEOptions,
  LocalAudioTrack,
  Room,
  RoomEvent,
  SimulateScenarioKind,
  TrackKind,
  TrackPublishOptions,
  TrackSource,
} from '@livekit/rtc-node'
import { createLogger } from '@monibot/logger'
import { encryptRoomData, perParticipantE2eeOptions, sharedKeyE2eeOptions } from '../src/e2ee'
import { applyMediaKeys, type MediaKey } from '../src/media-keys'

const logger = createLogger('MediaKeysE2E')

const required = (name: string) => {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is required`)
  return value
}

const livekitUrl = required('LIVEKIT_URL')
const apiKey = required('LIVEKIT_API_KEY')
const apiSecret = required('LIVEKIT_API_SECRET')

const RATE = 48_000
const FRAME_SIZE = RATE / 100
const DATA_EVERY_MS = 100
const PHASE_MS = 4_000
/** What MatrixRTC waits, by default, between sending a new key and using it. */
const USE_KEY_DELAY_MS = 1_000
/** A pause a listener would notice; jitter alone stays well under it. */
const MAX_GAP_MS = 200
const RECONNECT_TIMEOUT_MS = 15_000

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const newKey = () => crypto.getRandomValues(new Uint8Array(32))

function accessToken(room: string, identity: string): string {
  const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  const grant = { room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true }
  const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ iss: apiKey, sub: identity, nbf: now - 5, exp: now + 600, video: grant })}`
  return `${unsigned}.${createHmac('sha256', apiSecret).update(unsigned).digest('base64url')}`
}

/**
 * Whether practically all of the frame's energy is at `hz` (Goertzel). Encrypted audio decoded as
 * it comes is loud noise, and a frame of it reaches 0.7 by chance; a tone that passed the codec
 * stays near 1.
 */
function isTone(samples: Int16Array, hz: number): boolean {
  const coefficient = 2 * Math.cos((2 * Math.PI * hz) / RATE)
  let previous = 0
  let beforePrevious = 0
  let energy = 0
  for (const sample of samples) {
    const value = sample / 32_768
    const next = value + coefficient * previous - beforePrevious
    beforePrevious = previous
    previous = next
    energy += value * value
  }
  if (Math.sqrt(energy / samples.length) < 0.005) return false
  const atTone =
    previous * previous + beforePrevious * beforePrevious - coefficient * previous * beforePrevious
  return (2 * atTone) / (samples.length * energy) > 0.95
}

const TONES = { bot: 440, aluno: 880, aberto: 1_320, segunda: 2_200 }
type Tone = keyof typeof TONES
const isToneName = (name: string): name is Tone => name in TONES

/** Tones recognised and data read, by who or what they came from, each with when. */
type Seen = Map<string, number[]>
const note = (seen: Seen, from: string) => seen.set(from, [...(seen.get(from) ?? []), Date.now()])
const countSince = (seen: Seen, from: string, since: number) =>
  (seen.get(from) ?? []).filter((at) => at >= since).length
function longestGapSince(seen: Seen, from: string, since: number): number {
  const times = [since, ...(seen.get(from) ?? []).filter((at) => at >= since), Date.now()]
  return Math.max(...times.slice(1).map((at, i) => at - (times[i] ?? at)))
}

interface JoinOptions {
  encryption?: E2EEOptions
  /** Joins only to listen, when left out. */
  speaks?: Tone
  /** Runs before the connection, as the worker does. */
  prepare?: (room: Room) => void
}

async function join(roomName: string, identity: string, options: JoinOptions = {}) {
  const room = new Room()
  const heard: Seen = new Map()
  const read: Seen = new Map()
  let dataErrors = 0
  let speaking = true
  options.prepare?.(room)
  room.on(RoomEvent.TrackSubscribed, (track, publication) => {
    if (track.kind !== TrackKind.KIND_AUDIO) return
    void (async () => {
      const name = publication.name ?? ''
      if (!isToneName(name)) return
      for await (const frame of new AudioStream(track, RATE, 1))
        if (isTone(frame.data, TONES[name])) note(heard, name)
    })()
  })
  room.on(RoomEvent.DataReceived, (payload, participant) => {
    const text = new TextDecoder().decode(payload)
    if (participant && text.startsWith(`${participant.identity}:`)) note(read, participant.identity)
  })
  await room.connect(livekitUrl, accessToken(roomName, identity), {
    autoSubscribe: true,
    dynacast: false,
    encryption: options.encryption,
  })

  const speak = async (tone: Tone) => {
    const source = new AudioSource(RATE, 1)
    const publishOptions = new TrackPublishOptions()
    publishOptions.source = TrackSource.SOURCE_MICROPHONE
    const track = LocalAudioTrack.createAudioTrack(tone, source)
    await room.localParticipant?.publishTrack(track, publishOptions)
    void (async () => {
      const step = (2 * Math.PI * TONES[tone]) / RATE
      for (let phase = 0; speaking; phase += step * FRAME_SIZE) {
        const samples = Int16Array.from(
          { length: FRAME_SIZE },
          (_, i) => Math.sin(phase + step * i) * 8_000
        )
        await source.captureFrame(new AudioFrame(samples, RATE, 1, FRAME_SIZE))
      }
    })()
  }
  if (options.speaks) {
    await speak(options.speaks)
    void (async () => {
      for (let i = 0; speaking; i++) {
        const payload = new TextEncoder().encode(`${identity}:${i}`)
        await room.localParticipant
          ?.publishData(payload, { reliable: true })
          .catch(() => (dataErrors += 1))
        await sleep(DATA_EVERY_MS)
      }
    })()
  }
  return {
    room,
    heard,
    read,
    speak,
    dataErrors: () => dataErrors,
    trackIndexes: () =>
      (room.e2eeManager?.frameCryptors() ?? [])
        .filter((cryptor) => cryptor.participantIdentity === identity)
        .map((cryptor) => cryptor.keyIndex),
    leave: async () => {
      speaking = false
      await room.disconnect()
    },
  }
}
type Caller = Awaited<ReturnType<typeof join>>

const checks: { name: string; ok: boolean }[] = []
function check(name: string, ok: boolean, details?: Record<string, unknown>) {
  checks.push({ name, ok })
  logger[ok ? 'info' : 'error'](`${ok ? 'PASS' : 'FAIL'} ${name}`, details)
}

function checkFollows(name: string, listener: Caller, from: Tone, since: number) {
  const audioGapMs = longestGapSince(listener.heard, from, since)
  const dataGapMs = longestGapSince(listener.read, from, since)
  check(name, audioGapMs < MAX_GAP_MS && dataGapMs < DATA_EVERY_MS + MAX_GAP_MS, {
    audioGapMs,
    dataGapMs,
  })
}

function checkLocksOut(name: string, listener: Caller, from: Tone[], since: number) {
  const tones = from.map((tone) => countSince(listener.heard, tone, since))
  const data = from.map((tone) => countSince(listener.read, tone, since))
  check(
    name,
    [...tones, ...data].every((count) => count === 0),
    { tones, data }
  )
}

async function perParticipantKeys(): Promise<void> {
  const roomName = `media-keys-${crypto.randomUUID()}`
  const deliver: ((mediaKey: MediaKey) => void)[] = []
  const withKeys = (identity: string, speaks?: Tone) =>
    join(roomName, identity, {
      speaks,
      encryption: perParticipantE2eeOptions(),
      prepare: (room) => {
        deliver.push(applyMediaKeys(room, identity))
      },
    })
  const key = (participantIdentity: Tone, index: number): MediaKey => ({
    participantIdentity,
    key: newKey(),
    index,
  })

  const giveFirstKeys = (give = deliver.at(-1)) => {
    give?.(first.bot)
    give?.(first.aluno)
  }

  // Both have every key before being connected: MoniBot, even before the student is in the call.
  const first = { bot: key('bot', 0), aluno: key('aluno', 0) }
  const joiningBot = withKeys('bot', 'bot')
  giveFirstKeys()
  const bot = await joiningBot
  const joiningStudent = withKeys('aluno', 'aluno')
  giveFirstKeys()
  const student = await joiningStudent
  const [giveToBot, giveToStudent] = deliver
  // Gets the first keys and never the ones after, like someone who left; and only once connected.
  const former = await withKeys('antigo')
  giveFirstKeys()
  const keyless = await join(roomName, 'sem-chaves', { encryption: perParticipantE2eeOptions() })
  const plain = await join(roomName, 'sem-criptografia')
  const open = await join(roomName, 'aberto', { speaks: 'aberto' })

  await sleep(1_500)
  let since = Date.now()
  await sleep(PHASE_MS)
  checkFollows('the student hears and reads MoniBot', student, 'bot', since)
  checkFollows('MoniBot hears and reads the student', bot, 'aluno', since)
  checkFollows('whoever has the first keys follows the call', former, 'bot', since)

  // The indexes differ on purpose: MoniBot's data must not follow the student's.
  const second = { bot: key('bot', 1), aluno: key('aluno', 7) }
  since = Date.now()
  giveToBot?.(second.aluno)
  giveToStudent?.(second.bot)
  await sleep(USE_KEY_DELAY_MS)
  giveToBot?.(second.bot)
  giveToStudent?.(second.aluno)
  const changedAt = Date.now()
  await sleep(PHASE_MS)
  checkFollows('the student loses nothing in the key change', student, 'bot', since)
  checkFollows('MoniBot loses nothing in the key change', bot, 'aluno', since)
  // Past what was already on its way when the key changed.
  checkLocksOut('the first keys no longer follow', former, ['bot', 'aluno'], changedAt + 1_000)

  await bot.speak('segunda')
  await sleep(1_500)
  since = Date.now()
  await sleep(1_500)
  check(
    'a track published after the change uses the new key',
    longestGapSince(student.heard, 'segunda', since) < MAX_GAP_MS &&
      bot.trackIndexes().join() === '1,1',
    { trackIndexes: bot.trackIndexes() }
  )
  checkLocksOut('the first keys do not open that track', former, ['segunda'], 0)

  const republished = new Promise<void>((resolve) =>
    bot.room.once(RoomEvent.LocalTrackRepublished, () => resolve())
  )
  await bot.room.simulateScenario(SimulateScenarioKind.SIMULATE_FULL_RECONNECT)
  await Promise.race([republished, sleep(RECONNECT_TIMEOUT_MS)])
  await sleep(3_000)
  since = Date.now()
  await sleep(PHASE_MS)
  checkFollows('the student follows MoniBot after a full reconnection', student, 'bot', since)
  checkFollows('MoniBot follows the student after it', bot, 'aluno', since)
  check('the tracks published again use the new key', bot.trackIndexes().join() === '1,1', {
    trackIndexes: bot.trackIndexes(),
  })

  for (const [name, outsider] of [
    ['someone without keys', keyless],
    ['someone without encryption', plain],
  ] as const) {
    checkLocksOut(`${name} recognises nothing`, outsider, ['bot', 'aluno', 'segunda'], 0)
    checkFollows(`${name} does follow who does not encrypt`, outsider, 'aberto', since)
  }
  check('no data failed to be sent', bot.dataErrors() + student.dataErrors() === 0, {
    bot: bot.dataErrors(),
    student: student.dataErrors(),
  })
  await Promise.all([bot, student, former, keyless, plain, open].map((caller) => caller.leave()))
}

async function sharedPassword(): Promise<void> {
  const roomName = `shared-password-${crypto.randomUUID()}`
  const password = crypto.randomUUID()
  const joinWith = (identity: Tone) =>
    join(roomName, identity, {
      speaks: identity,
      encryption: sharedKeyE2eeOptions(password),
      prepare: encryptRoomData,
    })
  const bot = await joinWith('bot')
  const student = await joinWith('aluno')
  const outsider = await join(roomName, 'outra-senha', {
    encryption: sharedKeyE2eeOptions(crypto.randomUUID()),
  })
  await sleep(1_500)
  const since = Date.now()
  await sleep(PHASE_MS)
  checkFollows('shared password: the student hears and reads MoniBot', student, 'bot', since)
  checkFollows('shared password: MoniBot hears and reads the student', bot, 'aluno', since)
  checkLocksOut('shared password: another password opens nothing', outsider, ['bot', 'aluno'], 0)
  await Promise.all([bot, student, outsider].map((caller) => caller.leave()))
}

await perParticipantKeys()
await sharedPassword()
process.exit(checks.every(({ ok }) => ok) ? 0 : 1)
