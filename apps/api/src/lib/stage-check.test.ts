import { afterEach, describe, expect, test } from 'bun:test'
import { createPinnedConnect, parseTrustedEndpoints } from '@monibot/outbound'
import { checkLlm, checkStt, checkTts, type StageService } from './stage-check'

const servers: Bun.Server<undefined>[] = []
const serve = (answer: (request: Request) => Response | Promise<Response>): StageService => {
  const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: answer })
  servers.push(server)
  return {
    adapterId: 'openai-compatible',
    endpoint: `http://127.0.0.1:${server.port}/v1`,
    credential: 'chave',
    fetch: (input, init) => fetch(input, init),
    connect: createPinnedConnect({ trusted: new Set() }),
  }
}
afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true)
})

const event = (body: unknown) => `data: ${JSON.stringify(body)}\n\n`
const stream = (...chunks: string[]) =>
  new Response(chunks.join(''), { headers: { 'content-type': 'text/event-stream' } })
const answering = event({ choices: [{ delta: { content: 'Ok' } }] })
const llm = { model: 'm', temperature: null, reasoningEffort: null }
const tts = { model: 'v', voice: 'faber' }

describe('checkLlm', () => {
  test('sends the parameters of the pipeline and none that it leaves out', async () => {
    const bodies: Record<string, unknown>[] = []
    const service = serve(async (request) => {
      bodies.push((await request.json()) as Record<string, unknown>)
      return stream(answering)
    })
    expect(await checkLlm(service, llm)).toBeNull()
    expect(await checkLlm(service, { ...llm, temperature: 0, reasoningEffort: 'low' })).toBeNull()
    expect(bodies[0]).not.toHaveProperty('temperature')
    expect(bodies[0]).not.toHaveProperty('reasoning_effort')
    expect(bodies[1]).toMatchObject({ model: 'm', temperature: 0, reasoning_effort: 'low' })
  })

  test('names the only provider that may answer, and asks for nothing of the kind without one', async () => {
    const bodies: Record<string, unknown>[] = []
    const service = serve(async (request) => {
      bodies.push((await request.json()) as Record<string, unknown>)
      return stream(answering)
    })
    await checkLlm(service, llm)
    await checkLlm(service, { ...llm, provider: 'deepinfra/fp8' })
    expect(bodies[0]).not.toHaveProperty('provider')
    expect(bodies[1]?.provider).toEqual({
      only: ['deepinfra/fp8'],
      allow_fallbacks: false,
      require_parameters: true,
    })
  })

  test('stops at the first piece of an answer that would never end', async () => {
    let wasCancelled = false
    const service = serve(
      () =>
        new Response(
          new ReadableStream({
            async pull(controller) {
              controller.enqueue(new TextEncoder().encode(answering))
              await Bun.sleep(5)
            },
            cancel() {
              wasCancelled = true
            },
          })
        )
    )
    expect(await checkLlm(service, llm)).toBeNull()
    await Bun.sleep(100)
    expect(wasCancelled).toBe(true)
  })

  test('a comment sent to keep the connection open is not an answer', async () => {
    expect(
      await checkLlm(
        serve(() => stream(': PROCESSING\n\n', answering)),
        llm
      )
    ).toBeNull()
    expect(
      await checkLlm(
        serve(() => stream(': PROCESSING\n\n')),
        llm
      )
    ).toBe('bad_response')
  })

  test('an error inside a successful stream is a failure', async () => {
    const service = serve(() => stream(event({ error: { message: 'segredo' } })))
    expect(await checkLlm(service, llm)).toBe('request_refused')
  })

  test.each([
    [400, 'request_refused'],
    [401, 'unauthorized'],
    [402, 'limit_reached'],
    [404, 'request_refused'],
    [429, 'limit_reached'],
    [503, 'bad_status'],
  ])('status %i is %s', async (status, problem) => {
    expect(
      await checkLlm(
        serve(() => new Response('x', { status })),
        llm
      )
    ).toBe(problem as never)
  })

  test('a service that never answers does not hold the test', async () => {
    const service = serve(() => new Promise(() => undefined))
    expect(await checkLlm(service, llm, 100)).toBe('timeout')
  })
})

describe('checkTts', () => {
  test('a success without any audio is a failure', async () => {
    expect(
      await checkTts(
        serve(() => new Response(new Uint8Array(480))),
        tts
      )
    ).toBeNull()
    expect(
      await checkTts(
        serve(() => new Response(null)),
        tts
      )
    ).toBe('bad_response')
  })

  test('an error page is not audio', async () => {
    expect(
      await checkTts(
        serve(() => Response.json({ detail: 'x' })),
        tts
      )
    ).toBe('bad_response')
  })

  test('asks for another sample rate only when the pipeline does', async () => {
    const bodies: Record<string, unknown>[] = []
    const service = serve(async (request) => {
      bodies.push((await request.json()) as Record<string, unknown>)
      return new Response(new Uint8Array(480))
    })
    await checkTts(service, tts)
    await checkTts(service, { ...tts, sampleRateHz: 24_000 })
    expect(bodies[0]).not.toHaveProperty('sample_rate')
    expect(bodies[1]?.sample_rate).toBe(24_000)
  })
})

describe('checkTts, ElevenLabs', () => {
  const voice = { model: 'eleven_flash_v2_5', voice: 'voz1' }
  const speaking = (answer: (request: Request) => Response | Promise<Response>): StageService => {
    const service = serve(answer)
    return { ...service, adapterId: 'elevenlabs', endpoint: service.endpoint.replace('/v1', '') }
  }

  test('asks as the worker does, and leaves at the first sound', async () => {
    let asked: Request | undefined
    let isCancelled = false
    const service = speaking((request) => {
      asked = request
      return new Response(
        new ReadableStream({
          pull: (controller) => {
            controller.enqueue(new Uint8Array(480))
            return Bun.sleep(5)
          },
          cancel: () => {
            isCancelled = true
          },
        })
      )
    })
    expect(await checkTts(service, voice)).toBeNull()
    const { pathname, search } = new URL(asked?.url ?? '')
    expect(pathname + search).toBe('/v1/text-to-speech/voz1/stream?output_format=pcm_24000')
    expect(asked?.headers.get('xi-api-key')).toBe('chave')
    await Bun.sleep(50)
    expect(isCancelled).toBe(true)
  })

  test.each([
    [401, 'unauthorized'],
    [403, 'unauthorized'],
    [402, 'limit_reached'],
    [429, 'limit_reached'],
    [404, 'request_refused'],
    [500, 'bad_status'],
  ])('status %i is %s', async (status, problem) => {
    const service = speaking(() => Response.json({ detail: { status: 'x' } }, { status }))
    expect(await checkTts(service, voice)).toBe(problem as never)
  })

  test('silence, an error page and no answer are failures', async () => {
    const check = (answer: () => Response | Promise<Response>) =>
      checkTts(speaking(answer), voice, 100)
    expect(await check(() => new Response(null))).toBe('bad_response')
    expect(await check(() => Response.json({}))).toBe('bad_response')
    expect(await check(() => new Promise(() => undefined))).toBe('timeout')
  })
})

describe('checkStt', () => {
  const stt = { model: 'w', language: 'pt', mode: 'batch' } as const
  test('sends silence, and an empty transcription is a success', async () => {
    let form: FormData | undefined
    const service = serve(async (request) => {
      form = await request.formData()
      return Response.json({ text: '' })
    })
    expect(await checkStt(service, stt)).toBeNull()
    expect(form?.get('model')).toBe('w')
    expect(form?.get('language')).toBe('pt')
    const audio = form?.get('file')
    if (!(audio instanceof Blob)) throw new Error('No audio was sent')
    const bytes = new Uint8Array(await audio.arrayBuffer())
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe('RIFF')
    expect(bytes.slice(44).every((byte) => byte === 0)).toBe(true)
  })

  test('names the language in the field that the model takes', async () => {
    const sent: string[][] = []
    const service = serve(async (request) => {
      const names = [...(await request.formData()).keys()]
      sent.push(names.filter((name) => name.startsWith('language')))
      return Response.json({ text: '' })
    })
    for (const model of ['gpt-transcribe', 'gpt-4o-transcribe', 'openai/gpt-transcribe']) {
      await checkStt(service, { ...stt, model })
    }
    expect(sent).toEqual([['languages[]'], ['language'], ['language']])
  })

  test('another kind of answer is a failure', async () => {
    expect(
      await checkStt(
        serve(() => new Response('<html>')),
        stt
      )
    ).toBe('bad_response')
  })
})

describe('checkStt, ElevenLabs after the speech', () => {
  const stt = { model: 'scribe_v3', language: 'pt', mode: 'batch' } as const
  const serveElevenLabs = (answer: (request: Request) => Response | Promise<Response>) => {
    const service = serve(answer)
    return { ...service, adapterId: 'elevenlabs', endpoint: new URL(service.endpoint).origin }
  }

  test('sends silence with the key where the worker will, and no words are a success', async () => {
    let asked: { path: string; key: string | null; form: FormData } | undefined
    const service = serveElevenLabs(async (request) => {
      const { pathname: path } = new URL(request.url)
      asked = { path, key: request.headers.get('xi-api-key'), form: await request.formData() }
      return Response.json({ text: '', words: [] })
    })
    expect(await checkStt({ ...service, credential: 'chave' }, stt)).toBeNull()
    expect(asked).toMatchObject({ path: '/v1/speech-to-text', key: 'chave' })
    expect(asked?.form.get('model_id')).toBe('scribe_v3')
    expect(asked?.form.get('file')).toBeInstanceOf(Blob)
  })

  test('tells what to do about a refusal, and does not wait forever', async () => {
    const check = (answer: () => Response | Promise<Response>, timeoutMs?: number) =>
      checkStt(serveElevenLabs(answer), stt, timeoutMs)
    const refusing = (status: number, code: string) =>
      check(() => Response.json({ detail: { status: code, message: 'do serviço' } }, { status }))
    expect(await refusing(401, 'missing_permissions')).toBe('unauthorized')
    expect(await refusing(402, 'payment_required')).toBe('limit_reached')
    expect(await refusing(400, 'invalid_model_id')).toBe('request_refused')
    expect(await refusing(500, 'oops')).toBe('bad_status')
    expect(await check(() => new Response('<html>'))).toBe('bad_response')
    expect(await check(() => new Promise(() => undefined), 50)).toBe('timeout')
  })
})

describe('checkStt, live', () => {
  const stt = { model: 'scribe_v2_realtime', language: 'pt', mode: 'streaming' } as const
  const serveLive = (answer: (audio: Buffer) => object | undefined): StageService => {
    const server = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: (request, self) => (self.upgrade(request) ? undefined : new Response()),
      websocket: {
        open: (socket) => void socket.send(JSON.stringify({ message_type: 'session_started' })),
        message: (socket, data) => {
          const { audio_base_64, commit } = JSON.parse(String(data))
          const reply = commit ? answer(Buffer.from(audio_base_64, 'base64')) : undefined
          if (reply) socket.send(JSON.stringify(reply))
        },
      },
    })
    servers.push(server)
    const endpoint = `http://127.0.0.1:${server.port}`
    return {
      adapterId: 'elevenlabs',
      endpoint,
      credential: 'chave',
      fetch: () => Promise.reject(new Error('It has no HTTP part')),
      connect: createPinnedConnect({ trusted: parseTrustedEndpoints(endpoint) }),
    }
  }

  test('sends enough silence to be transcribed, and no words are a success', async () => {
    let audio: Buffer = Buffer.alloc(0)
    const service = serveLive((sent) => {
      audio = sent
      return { message_type: 'committed_transcript', text: '' }
    })
    expect(await checkStt(service, stt)).toBeNull()
    expect(audio.byteLength).toBeGreaterThan(2 * 16_000 * 2)
    expect(audio.every((byte) => byte === 0)).toBe(true)
  })

  test('tells what to do about a refusal, and does not wait forever', async () => {
    const refusing = (message_type: string) =>
      checkStt(
        serveLive(() => ({ message_type, error: 'texto do serviço' })),
        stt
      )
    expect(await refusing('auth_error')).toBe('unauthorized')
    expect(await refusing('quota_exceeded')).toBe('limit_reached')
    expect(await refusing('invalid_request')).toBe('request_refused')
    expect(await refusing('transcriber_error')).toBe('bad_status')
    expect(
      await checkStt(
        serveLive(() => undefined),
        stt,
        50
      )
    ).toBe('timeout')
  })
})
