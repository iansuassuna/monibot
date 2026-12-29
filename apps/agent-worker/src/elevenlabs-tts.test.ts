import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { createServer, type Socket } from 'node:net'
import { initializeLogger, voice } from '@livekit/agents'
import type { AudioFrame } from '@livekit/rtc-node'
import { createPinnedFetch } from '@monibot/outbound'
import { ElevenLabsTts } from './elevenlabs-tts'

initializeLogger({ pretty: false, level: 'silent' })

const BYTES_PER_SECOND = 24_000 * 2
type Answer = (text: string, request: Request) => Response | Promise<Response>

const sound = (seconds = 0.2) => new Response(new Uint8Array(BYTES_PER_SECOND * seconds))
let answer: Answer = () => sound()
let asked: string[] = []
const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch: async (request) => {
    const { text } = (await request.json()) as { text: string }
    asked.push(text)
    return answer(text, request)
  },
})
afterAll(() => server.stop(true))
beforeEach(() => {
  answer = () => sound()
  asked = []
})

const createTts = (endpoint = server.url.origin) => {
  const failures: string[] = []
  const tts = new ElevenLabsTts({
    endpoint,
    apiKey: 'chave-de-voz',
    model: 'eleven_flash_v2_5',
    voice: 'voz1',
    fetch: createPinnedFetch({ trusted: new Set([endpoint]) }),
  })
  tts.on('error', ({ error, recoverable }) => {
    expect(recoverable).toBe(false)
    failures.push(String(error))
  })
  return { tts, failures }
}
const samplesOf = (frames: AudioFrame[]) =>
  frames.flatMap(({ data }) => Array.from(data.slice(0, data.length)))
const until = async (isTrue: () => boolean) => {
  const deadline = Date.now() + 2_000
  while (!isTrue()) {
    if (Date.now() > deadline) throw new Error('It did not happen')
    await Bun.sleep(2)
  }
}

describe('ElevenLabsTts', () => {
  test('the audio plays while the rest of the sentence is still being made', async () => {
    const rest = Promise.withResolvers<void>()
    answer = () =>
      new Response(
        new ReadableStream({
          async start(controller) {
            controller.enqueue(new Uint8Array(BYTES_PER_SECOND / 2))
            await rest.promise
            controller.enqueue(new Uint8Array(BYTES_PER_SECOND / 2))
            controller.close()
          },
        })
      )
    const { tts } = createTts()
    const speech = tts.synthesize('Pense no problema.')
    const first = await speech.next()
    expect(first.value?.final).toBe(false)
    rest.resolve()
    const others = await Array.fromAsync(speech)
    expect(others.at(-1)?.final).toBe(true)
    expect(others.filter(({ final }) => final)).toHaveLength(1)
  })

  test('a sample cut in half between two pieces is put back together', async () => {
    const samples = Int16Array.from({ length: 6_001 }, (_, index) => (index * 7) % 30_000)
    const bytes = new Uint8Array(samples.buffer)
    answer = () =>
      new Response(
        new ReadableStream({
          async start(controller) {
            for (let from = 0; from < bytes.length; from += 1_333) {
              controller.enqueue(bytes.slice(from, from + 1_333))
              await Bun.sleep(1)
            }
            controller.close()
          },
        })
      )
    const { tts, failures } = createTts()
    const frames = await Array.fromAsync(tts.synthesize('Pense.'), ({ frame }) => frame)
    expect(samplesOf(frames)).toEqual([...samples])
    expect(failures).toEqual([])
  })

  test.each([401, 402, 429, 500])('status %i fails once and repeats nothing', async (status) => {
    answer = () => Response.json({ detail: 'chave-de-voz: Pense no problema.' }, { status })
    const { tts, failures } = createTts()
    expect(await Array.fromAsync(tts.synthesize('Pense no problema.'))).toEqual([])
    expect(failures).toEqual([`ElevenLabsSpeechError: ElevenLabs did not speak: http_${status}`])
    expect(asked).toHaveLength(1)
  })

  test('a sentence without any sound, or cut in the middle, is a failure', async () => {
    answer = () => new Response(null)
    const silent = createTts()
    await Array.fromAsync(silent.tts.synthesize('Pense.'))
    expect(silent.failures).toEqual(['ElevenLabsSpeechError: ElevenLabs did not speak: no_audio'])

    const sockets: Socket[] = []
    const broken = createServer((socket) => {
      sockets.push(socket)
      socket.on('error', () => undefined)
      socket.once('data', () => {
        socket.write('HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n')
        socket.write(`2580\r\n${'\0'.repeat(0x2580)}\r\n`)
        setTimeout(() => socket.destroy(), 20)
      })
    })
    await new Promise<void>((resolve) => broken.listen(0, '127.0.0.1', resolve))
    const address = broken.address()
    if (address === null || typeof address === 'string') throw new Error('No port')
    const cut = createTts(`http://127.0.0.1:${address.port}`)
    try {
      await Array.fromAsync(cut.tts.synthesize('Pense.'))
      expect(cut.failures).toHaveLength(1)
    } finally {
      broken.close()
      for (const socket of sockets) socket.destroy()
    }
  })

  test('no more than two sentences are asked for at once, in the order of the answer', async () => {
    const open = new Map<string, () => void>()
    let atOnce = 0
    let most = 0
    answer = async (text) => {
      atOnce += 1
      most = Math.max(most, atOnce)
      await new Promise<void>((resolve) => open.set(text, resolve))
      atOnce -= 1
      return sound()
    }
    const { tts, failures } = createTts()
    const sentences = ['Um.', 'Dois.', 'Três.', 'Quatro.']
    const all = sentences.map((text) => Array.fromAsync(tts.synthesize(text)))
    for (const text of sentences) {
      await until(() => open.has(text))
      open.get(text)?.()
    }
    expect((await Promise.all(all)).every((frames) => frames.length > 0)).toBe(true)
    expect(asked).toEqual(sentences)
    expect(most).toBe(2)
    expect(failures).toEqual([])
  })

  test('a cut answer is no failure, frees its places, and what waited is never asked', async () => {
    let aborted = 0
    answer = (_text, request) =>
      new Promise(() => {
        request.signal.addEventListener('abort', () => {
          aborted += 1
        })
      })
    const { tts, failures } = createTts()
    const cut = new AbortController()
    const all = ['Um.', 'Dois.', 'Três.', 'Quatro.', 'Cinco.'].map((text) =>
      Array.fromAsync(tts.synthesize(text, undefined, cut.signal))
    )
    await until(() => asked.length === 2)
    cut.abort()
    expect((await Promise.all(all)).flat()).toEqual([])
    await until(() => aborted === 2)
    expect(failures).toEqual([])

    answer = () => sound()
    const next = ['A.', 'B.', 'C.'].map((text) => Array.fromAsync(tts.synthesize(text)))
    expect((await Promise.all(next)).every((frames) => frames.length > 0)).toBe(true)
    expect(asked).toEqual(['Um.', 'Dois.', 'A.', 'B.', 'C.'])
  })

  test('a voice session speaks with it, sentence by sentence', async () => {
    const { tts, failures } = createTts()
    const session = new voice.AgentSession({ vad: null, tts })
    const played: number[] = []
    class Playback extends voice.AudioOutput {
      override async captureFrame(frame: AudioFrame): Promise<void> {
        await super.captureFrame(frame)
        if (played.length === 0) this.onPlaybackStarted(Date.now())
        played.push(frame.samplesPerChannel)
      }
      override flush(): void {
        super.flush()
        if (played.length > 0) this.onPlaybackFinished({ playbackPosition: 1, interrupted: false })
      }
      override clearBuffer(): void {}
    }
    session.output.audio = new Playback(24_000)
    await session.start({ agent: new voice.Agent({ instructions: '' }) })
    try {
      await session
        .say('Primeiro pense no problema inteiro. Depois separe as entradas do programa.')
        .waitForPlayout()
      expect(asked).toHaveLength(2)
      expect(played.length).toBeGreaterThan(0)
      expect(failures).toEqual([])
    } finally {
      await session.close()
    }
  })
})
