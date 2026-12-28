import { afterEach, describe, expect, test } from 'bun:test'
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
})

describe('checkStt', () => {
  const stt = { model: 'w', language: 'pt' }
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

  test('another kind of answer is a failure', async () => {
    expect(
      await checkStt(
        serve(() => new Response('<html>')),
        stt
      )
    ).toBe('bad_response')
  })
})
