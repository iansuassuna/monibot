import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { initializeLogger } from '@livekit/agents'
import { AudioFrame } from '@livekit/rtc-node'
import { createPinnedFetch } from '@monibot/outbound'
import { ElevenLabsStt } from './elevenlabs-stt'

initializeLogger({ pretty: false, level: 'silent' })

let answer: () => Response | Promise<Response>
let sent: FormData | undefined
let key: string | null = null
const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch: async (request) => {
    sent = await request.formData()
    key = request.headers.get('xi-api-key')
    return answer()
  },
})
afterAll(() => server.stop(true))
beforeEach(() => {
  answer = () => Response.json({ text: 'O laço não termina.', language_code: 'por', words: [] })
  sent = undefined
})

const createStt = () =>
  new ElevenLabsStt({
    endpoint: server.url.origin,
    apiKey: 'chave-de-voz',
    model: 'scribe_v3',
    language: 'pt',
    fetch: createPinnedFetch({ trusted: new Set([server.url.origin]) }),
  })
const frameOf = (samples: Int16Array) => new AudioFrame(samples, 24_000, 1, samples.length)
const speech = frameOf(new Int16Array(2_400).fill(7))

describe('ElevenLabsStt', () => {
  test('sends what was said and nothing around it, at the rate it was recorded', async () => {
    // Frames of the voice detection are windows over a longer recording.
    const recording = Int16Array.from({ length: 100 }, (_, index) => index)
    await createStt().recognize([
      frameOf(recording.subarray(10, 20)),
      frameOf(recording.subarray(20, 25)),
    ])
    const file = sent?.get('file')
    if (!(file instanceof Blob)) throw new Error('No audio was sent')
    const wav = new DataView(await file.arrayBuffer())
    expect(wav.getUint32(24, true)).toBe(24_000)
    expect(wav.getUint32(40, true)).toBe(15 * 2)
    const samples = Array.from({ length: 15 }, (_, index) => wav.getInt16(44 + index * 2, true))
    expect(samples).toEqual(Array.from({ length: 15 }, (_, index) => index + 10))
    expect(wav.byteLength).toBe(44 + 15 * 2)
  })

  test('asks for words only: a described laugh is not something the student said', async () => {
    const event = await createStt().recognize(speech)
    expect(event.alternatives?.[0]?.text).toBe('O laço não termina.')
    expect(key).toBe('chave-de-voz')
    expect(Object.fromEntries([...(sent ?? [])].filter(([name]) => name !== 'file'))).toEqual({
      model_id: 'scribe_v3',
      language_code: 'pt',
      tag_audio_events: 'false',
      diarize: 'false',
      timestamps_granularity: 'none',
    })
  })

  test('tells how long each request took, which is what the study measures', async () => {
    const durations: number[] = []
    const stt = createStt()
    stt.on('metrics_collected', ({ durationMs }) => durations.push(durationMs))
    answer = async () => {
      await Bun.sleep(30)
      return Response.json({ text: '' })
    }
    await stt.recognize(speech)
    expect(durations).toHaveLength(1)
    expect(durations[0]).toBeGreaterThanOrEqual(29)
  })

  test.each([
    ['http_401', () => new Response('chave-de-voz errada', { status: 401 })],
    ['http_429', () => new Response('O laço', { status: 429 })],
    ['bad_response', () => new Response('O laço não termina.')],
    ['bad_response', () => Response.json({ transcripts: [{ text: 'O laço' }] })],
  ])('a failure is %s, without what was said nor the key', async (code, failure) => {
    answer = failure
    const error = await createStt()
      .recognize(speech)
      .then(
        () => undefined,
        (reason: unknown) => reason
      )
    expect(error).toMatchObject({ code })
    expect(Bun.inspect(error)).not.toMatch(/laço|chave-de-voz/)
  })

  test('giving up ends the request at once', async () => {
    answer = () => new Promise(() => undefined)
    const startedAt = Date.now()
    const given = createStt().recognize(speech, AbortSignal.timeout(50))
    expect(await given.catch((error: Error) => error.name)).toBe('TimeoutError')
    expect(Date.now() - startedAt).toBeLessThan(1_000)
  })
})
