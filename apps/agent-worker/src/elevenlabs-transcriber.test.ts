import { afterEach, describe, expect, test } from 'bun:test'
import { AudioFrame } from '@livekit/rtc-node'
import { createPinnedConnect, parseTrustedEndpoints } from '@monibot/outbound'
import { createElevenLabsTranscriber } from './elevenlabs-transcriber'

const RATE = 24_000
interface Chunk {
  audio: Buffer
  commit: boolean
  sampleRate: number
}
interface Service {
  /** What the service says to each chunk, as `[message_type, text]` or a raw message. */
  onChunk?: (chunk: Chunk, index: number) => (readonly [string, string] | string)[]
  onOpen?: (close: () => void) => void
  /** Before the connection opens. */
  delayMs?: number
}

const servers: { stop: (now: boolean) => unknown }[] = []
afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true)
})

function serve({ onChunk = () => [], onOpen, delayMs = 0 }: Service) {
  const chunks: Chunk[] = []
  const requests: { query: Record<string, string>; key: string | null }[] = []
  let closed = 0
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request, self) {
      const { searchParams } = new URL(request.url)
      const key = request.headers.get('xi-api-key')
      requests.push({ query: Object.fromEntries(searchParams), key })
      await Bun.sleep(delayMs)
      return self.upgrade(request) ? undefined : new Response(null, { status: 400 })
    },
    websocket: {
      open: (socket) => {
        socket.send(JSON.stringify({ message_type: 'session_started' }))
        onOpen?.(() => socket.close())
      },
      close: () => {
        closed++
      },
      message: (socket, data) => {
        const { audio_base_64, commit, sample_rate } = JSON.parse(String(data))
        const chunk = {
          audio: Buffer.from(audio_base_64, 'base64'),
          commit,
          sampleRate: sample_rate,
        }
        chunks.push(chunk)
        for (const answer of onChunk(chunk, chunks.length - 1)) {
          const [message_type, text] = answer
          socket.send(typeof answer === 'string' ? answer : JSON.stringify({ message_type, text }))
        }
      },
    },
  })
  servers.push(server)
  const endpoint = `http://127.0.0.1:${server.port}`
  const transcriber = createElevenLabsTranscriber({
    endpoint,
    apiKey: 'chave-secreta',
    model: 'scribe_v2_realtime',
    language: 'pt',
    connect: createPinnedConnect({ trusted: parseTrustedEndpoints(endpoint) }),
  })
  return { transcriber, chunks, requests, closed: () => closed }
}

/** `seconds` of audio whose samples all have this value, in frames of 32 ms. */
function speech(seconds: number, value = 1): AudioFrame[] {
  const size = RATE * 0.032
  return Array.from({ length: Math.round(seconds / 0.032) }, () => {
    return new AudioFrame(new Int16Array(size).fill(value), RATE, 1, size)
  })
}

function start(service: Service, signal = AbortSignal.timeout(5000)) {
  const partials: string[] = []
  const server = serve(service)
  const transcription = server.transcriber.start({
    onPartial: (text) => partials.push(text),
    signal,
  })
  return { ...server, partials, transcription }
}

const FINAL = 'committed_transcript'
const PARTIAL = 'partial_transcript'

describe('createElevenLabsTranscriber', () => {
  test('what is said before the connection opens arrives whole and in order', async () => {
    const { transcription, chunks, requests } = start({
      delayMs: 60,
      onChunk: ({ commit }) => (commit ? [[FINAL, ' O que é um laço? ']] : []),
    })
    const frames = [...speech(0.32, 1), ...speech(0.32, 2)]
    for (const frame of frames) transcription.push(frame)
    expect(await transcription.finish()).toBe('O que é um laço?')

    const sent = Buffer.concat(chunks.map(({ audio }) => audio))
    expect(sent.equals(Buffer.concat(frames.map(({ data }) => Buffer.from(data.buffer))))).toBe(
      true
    )
    expect(chunks.map(({ commit }) => commit).filter(Boolean)).toHaveLength(1)
    expect(chunks.at(-1)?.commit).toBe(true)
    expect(requests).toEqual([
      {
        key: 'chave-secreta',
        query: {
          model_id: 'scribe_v2_realtime',
          language_code: 'pt',
          audio_format: 'pcm_24000',
          commit_strategy: 'manual',
        },
      },
    ])
  })

  test('the audio is copied: the voice detection reuses its memory', async () => {
    const { transcription, chunks } = start({
      onChunk: ({ commit }) => (commit ? [[FINAL, 'oi']] : []),
    })
    const [frame] = speech(0.032, 7)
    if (!frame) throw new Error('No frame')
    transcription.push(frame)
    frame.data.fill(0)
    await transcription.finish()
    expect(chunks[0]?.audio.readInt16LE(0)).toBe(7)
  })

  test('a correction replaces the words before it, also after a long speech was cut', async () => {
    let commits = 0
    const { transcription, partials } = start({
      onChunk: ({ commit }, index) => {
        if (index === 0)
          return [
            [PARTIAL, 'o que é um lápis'],
            [PARTIAL, 'o que é um laço'],
          ]
        if (!commit) return []
        commits++
        return commits === 1
          ? [
              [FINAL, 'O que é um laço'],
              [PARTIAL, 'e uma'],
            ]
          : [[FINAL, 'e uma lista?']]
      },
    })
    for (const frame of speech(27)) transcription.push(frame)
    expect(await transcription.finish()).toBe('O que é um laço e uma lista?')
    expect(commits).toBe(2)
    expect(partials).toEqual([
      'o que é um lápis',
      'o que é um laço',
      'O que é um laço',
      'O que é um laço e uma',
    ])
  })

  test('noise has no words, and is not a failure', async () => {
    const { transcription, closed } = start({
      onChunk: ({ commit }) => (commit ? [[FINAL, '']] : []),
    })
    for (const frame of speech(0.2)) transcription.push(frame)
    expect(await transcription.finish()).toBe('')
    await Bun.sleep(20)
    expect(closed()).toBe(1)
  })

  test('a failure loses the speech, and never repeats what the service said', async () => {
    const failing = async (service: Service) => {
      const { transcription } = start(service)
      for (const frame of speech(0.3)) transcription.push(frame)
      await Bun.sleep(30)
      return transcription.finish().then(
        (text) => `heard: ${text}`,
        (error: Error) => error.message
      )
    }
    const refused = JSON.stringify({ message_type: 'auth_error', error: 'key chave-secreta' })
    expect(await failing({ onChunk: () => [refused] })).toBe(
      'Live transcription failed: auth_error'
    )
    const unknown = JSON.stringify({ message_type: 'novidade', error: 'O que é um laço' })
    expect(await failing({ onChunk: () => [unknown] })).toBe('Live transcription failed: error')
    expect(await failing({ onChunk: () => ['<html>'] })).toBe(
      'Live transcription failed: bad_message'
    )
    expect(await failing({ onOpen: (close) => close() })).toBe('Live transcription failed: closed')
  })

  test('giving up closes the connection, and late words are ignored', async () => {
    const abort = new AbortController()
    const { transcription, closed, partials } = start({}, abort.signal)
    for (const frame of speech(0.2)) transcription.push(frame)
    const text = transcription.finish()
    await Bun.sleep(30)
    abort.abort(new Error('desistiu'))
    expect(await text.catch((error: Error) => error.message)).toBe('desistiu')
    await Bun.sleep(20)
    expect(closed()).toBe(1)
    expect(partials).toEqual([])
  })
})
