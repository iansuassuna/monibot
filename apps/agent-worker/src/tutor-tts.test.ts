import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { createServer } from 'node:net'
import { initializeLogger, voice } from '@livekit/agents'
import type { AudioFrame } from '@livekit/rtc-node'
import { REPEAT_REQUEST } from './repeat-request'
import { TutorTts } from './tutor-tts'

initializeLogger({ pretty: false, level: 'silent' })

/** One more than the unrecoverable errors the SDK tolerates (3), plus the first sentence. */
const LONG_ANSWER = [
  'Primeiro pense no problema inteiro.',
  'Depois separe as entradas do programa.',
  'Agora escolha uma estrutura de repetição.',
  'Em seguida escreva a condição de parada.',
  'Por fim teste com valores pequenos.',
]
const SAMPLE_RATE = 24_000

type VoiceServer = (request: Request) => Response | Promise<Response>
const speech = () => new Response(new Uint8Array(SAMPLE_RATE / 5))
let answerRequest: VoiceServer = speech
const server = Bun.serve({ port: 0, fetch: (request) => answerRequest(request) })
afterAll(() => server.stop(true))

/** Plays instantly: a segment ends as soon as its last frame arrives. */
class InstantPlayback extends voice.AudioOutput {
  private playedSeconds = 0

  constructor() {
    super(SAMPLE_RATE)
  }

  override async captureFrame(frame: AudioFrame): Promise<void> {
    await super.captureFrame(frame)
    if (this.playedSeconds === 0) this.onPlaybackStarted(Date.now())
    this.playedSeconds += frame.samplesPerChannel / frame.sampleRate
  }

  override flush(): void {
    super.flush()
    if (this.playedSeconds === 0) return
    const playbackPosition = this.playedSeconds
    this.playedSeconds = 0
    this.onPlaybackFinished({ playbackPosition, interrupted: false })
  }

  override clearBuffer(): void {}
}

let session: voice.AgentSession
let errors: { type: string; recoverable: boolean }[]
let states: string[]
let closed: boolean

beforeEach(async () => {
  answerRequest = speech
  errors = []
  states = []
  closed = false
  session = new voice.AgentSession({
    vad: null,
    tts: new TutorTts({
      apiKey: 'local',
      voice: 'alloy',
      baseURL: `${server.url}v1`,
      model: 'piper',
    }),
  })
  session.on(voice.AgentSessionEventTypes.Error, ({ error }) => {
    if (error.type === 'tts_error') errors.push(error)
  })
  session.on(voice.AgentSessionEventTypes.Close, () => {
    closed = true
  })
  session.on(voice.AgentSessionEventTypes.AgentStateChanged, ({ newState }) => {
    states.push(newState)
  })
  session.output.audio = new InstantPlayback()
  await session.start({ agent: new voice.Agent({ instructions: '' }) })
})
afterEach(() => session.close())

describe('TutorTts', () => {
  test('a voice generated at another rate plays at its own speed', async () => {
    // Like speaches with Piper: one second of speech, at the voice's rate unless another is asked.
    answerRequest = async (request) => {
      const { sample_rate: rate = 22_050 } = (await request.json()) as { sample_rate?: number }
      return new Response(new Uint8Array(rate * 2))
    }
    const tts = new TutorTts({
      apiKey: 'local',
      voice: 'alloy',
      baseURL: `${server.url}v1`,
      model: 'piper',
    })
    const frames = await Array.fromAsync(tts.synthesize('Um segundo de fala.'))
    const seconds = frames.reduce(
      (total, { frame }) => total + frame.samplesPerChannel / frame.sampleRate,
      0
    )
    expect(seconds).toBeCloseTo(1, 2)
  })

  test('a long answer cut before its first audio leaves the session able to speak', async () => {
    const firstSentence = Promise.withResolvers<Response>()
    const allRequested = Promise.withResolvers<void>()
    const restAborted = Promise.withResolvers<void>()
    let requested = 0
    let aborted = 0
    answerRequest = (request) => {
      requested += 1
      if (requested === LONG_ANSWER.length) allRequested.resolve()
      if (requested === 1) return firstSentence.promise
      return new Promise(() => {
        request.signal.addEventListener('abort', () => {
          aborted += 1
          if (aborted === LONG_ANSWER.length - 1) restAborted.resolve()
        })
      })
    }

    const answer = session.say(LONG_ANSWER.join(' '))
    await allRequested.promise
    session.interrupt()
    // The SDK only drops the other sentences once the first one arrives.
    firstSentence.resolve(speech())
    await Promise.all([restAborted.promise, answer.waitForPlayout()])

    expect(errors).toEqual([])
    expect(closed).toBe(false)
    expect(states).not.toContain('speaking')

    answerRequest = speech
    await session.say('Esta é a resposta seguinte.').waitForPlayout()
    expect(states).toContain('speaking')
  })

  test('a voice server that refuses the request is still an unrecoverable error', async () => {
    answerRequest = () => new Response(null, { status: 500 })
    await session.say('Primeiro pense no problema inteiro.').waitForPlayout()
    expect(errors).toMatchObject([{ type: 'tts_error', recoverable: false }])
  })

  test('the request to repeat is spoken whole after a transcription fails', async () => {
    // speaches closes the connection after an error 500 without announcing it in the response.
    const audio = Buffer.alloc(SAMPLE_RATE / 5)
    const speaches = createServer((socket) => {
      let hasFailed = false
      socket.on('error', () => {})
      socket.on('data', (data) => {
        if (hasFailed) {
          socket.resetAndDestroy()
        } else if (data.includes('/transcriptions')) {
          hasFailed = true
          socket.write('HTTP/1.1 500 Internal Server Error\r\nContent-Length: 0\r\n\r\n')
        } else {
          socket.write(`HTTP/1.1 200 OK\r\nContent-Length: ${audio.length}\r\n\r\n`)
          socket.write(audio)
        }
      })
    })
    await new Promise<void>((resolve) => speaches.listen(0, '127.0.0.1', resolve))
    const address = speaches.address()
    if (address === null || typeof address === 'string') throw new Error('No port')
    const baseURL = `http://127.0.0.1:${address.port}/v1`
    const tts = new TutorTts({ apiKey: 'local', voice: 'alloy', baseURL, model: 'piper' })
    const failures: unknown[] = []
    tts.on('error', ({ error }) => failures.push(error))

    try {
      const transcription = await fetch(`${baseURL}/audio/transcriptions`, { method: 'POST' })
      await transcription.arrayBuffer()
      const firstSentence = REPEAT_REQUEST.slice(0, REPEAT_REQUEST.indexOf('.') + 1)
      const frames = await Array.fromAsync(tts.synthesize(firstSentence))

      expect(failures).toEqual([])
      expect(frames.length).toBeGreaterThan(0)
    } finally {
      speaches.close()
    }
  })
})
