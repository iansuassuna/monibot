import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { logger as sdkLogger } from 'matrix-js-sdk/lib/logger'
import {
  type CallParticipant,
  callMemberIdentity,
  createMatrixCall,
  type MatrixCall,
  type MatrixCallOptions,
  type MediaKey,
} from './matrix-call'

const ROOM = '!call:test'
const AGENT = '@monibot-chamada:test'
const STUDENT = '@aluno-1:test'
const TOKEN = 'secret-access-token'
const TRANSPORT = { type: 'm.livekit', url: 'ws://livekit.test' } as const

type Json = Record<string, unknown>

/**
 * The part of a homeserver the client talks to, so that the real SDK runs in the tests. It answers
 * as Synapse does, and `requests` keeps what it was asked, in order.
 */
class FakeHomeserver {
  readonly requests: string[] = []
  encrypted = true
  syncHangs = false
  tokenRevoked = false
  /** Presences to refuse, as a homeserver in trouble does. */
  failSends = 0
  /** Holds the answer to the next presence until resolved. */
  holdSend: Promise<void> | undefined
  /** Cancellations of the automatic leave to refuse. */
  failCancels = 0
  /** Refuses to schedule automatic leaves, in a way the SDK does not retry. */
  refuseLeaves = false
  readonly scheduled = new Set<string>()
  private pending: Json[] = []
  private wake: (() => void) | undefined
  private count = 0
  private readonly server = Bun.serve({ port: 0, fetch: (request) => this.answer(request) })

  get url() {
    return `http://127.0.0.1:${this.server.port}`
  }

  close() {
    this.server.stop(true)
  }

  presence(sender: string, deviceId: string, memberId: string, membership = 'join', ts?: number) {
    const joined = {
      application: { type: 'm.call' },
      transports: { published: [TRANSPORT], can_subscribe: ['m.livekit'] },
    }
    this.deliver(
      sender,
      'm.rtc.member',
      {
        slot_id: 'm.call#ROOM',
        msc4354_sticky_key: memberId,
        ...(membership === 'join'
          ? {
              ...joined,
              member: { id: memberId, membership, user_id: sender, device_id: deviceId },
            }
          : { member: { id: memberId, membership } }),
      },
      { ts }
    )
  }

  private deliver(
    sender: string,
    type: string,
    content: Json,
    { ts = Date.now(), unsigned = {} }: { ts?: number | undefined; unsigned?: Json } = {}
  ) {
    this.pending.push({
      type,
      sender,
      content,
      unsigned,
      event_id: `$${++this.count}`,
      origin_server_ts: ts,
      msc4354_sticky: { duration_ms: 3_600_000 },
    })
    this.wake?.()
  }

  private state(): Json[] {
    const event = (type: string, stateKey: string, content: Json, sender = '@monibot:test') => ({
      type,
      state_key: stateKey,
      content,
      sender,
      event_id: `$${++this.count}`,
      origin_server_ts: 1,
    })
    return [
      event('m.room.create', '', { room_version: '11' }),
      event('m.room.member', AGENT, { membership: 'join' }, AGENT),
      event('m.room.member', STUDENT, { membership: 'join' }, STUDENT),
      ...(this.encrypted
        ? [event('m.room.encryption', '', { algorithm: 'm.megolm.v1.aes-sha2' })]
        : []),
    ]
  }

  private async sync(since: string | null): Promise<Response> {
    if (this.syncHangs) return new Promise(() => {})
    if (since && this.pending.length === 0) {
      await new Promise<void>((resolve) => {
        this.wake = resolve
        setTimeout(resolve, 5_000)
      })
    }
    const events = this.pending.splice(0)
    return Response.json({
      next_batch: `s${++this.count}`,
      device_one_time_keys_count: { signed_curve25519: 50 },
      rooms: {
        join: {
          [ROOM]: { state: { events: since ? [] : this.state() }, timeline: { events } },
        },
      },
    })
  }

  private async answer(request: Request): Promise<Response> {
    const { pathname, searchParams } = new URL(request.url)
    if (pathname.endsWith('/versions')) {
      return Response.json({
        versions: ['v1.11'],
        unstable_features: { 'org.matrix.msc4140': true, 'org.matrix.msc4354': true },
      })
    }
    if (this.tokenRevoked) {
      return Response.json({ errcode: 'M_UNKNOWN_TOKEN', error: 'Revoked' }, { status: 401 })
    }
    if (pathname.endsWith('/sync')) {
      this.requests.push('sync')
      return this.sync(searchParams.get('since'))
    }
    if (pathname.includes('/send/')) return this.receive(request, pathname, searchParams)
    if (pathname.includes('/delayed_events/')) return this.manageLeave(request, pathname)
    if (pathname.endsWith('/filter')) return Response.json({ filter_id: 'f' })
    if (pathname.endsWith('/keys/upload')) {
      return Response.json({ one_time_key_counts: { signed_curve25519: 50 } })
    }
    if (pathname.endsWith('/keys/query')) {
      const asked = (await request.json()) as { device_keys: Json }
      // A user left out of the answer is asked about for ever.
      const none = Object.keys(asked.device_keys).map((user) => [user, {}])
      return Response.json({ device_keys: Object.fromEntries(none) })
    }
    if (pathname.endsWith('/pushrules/')) return Response.json({ global: {} })
    return Response.json({ errcode: 'M_UNRECOGNIZED', error: 'Unknown' }, { status: 404 })
  }

  private async receive(request: Request, path: string, query: URLSearchParams): Promise<Response> {
    const content = (await request.json()) as Json
    if (query.has('org.matrix.msc4140.delay')) {
      if (this.refuseLeaves) {
        return Response.json({ errcode: 'M_INVALID_PARAM', error: 'No' }, { status: 400 })
      }
      const delayId = `d${++this.count}`
      this.scheduled.add(delayId)
      this.requests.push('schedule leave')
      return Response.json({ delay_id: delayId })
    }
    if (this.failSends > 0) {
      this.failSends--
      this.requests.push('refused presence')
      return Response.json({ errcode: 'M_UNKNOWN', error: 'Trouble' }, { status: 500 })
    }
    this.requests.push('presence')
    const held = this.holdSend
    this.holdSend = undefined
    await held
    this.requests.push('presence stored')
    const parts = path.split('/')
    this.deliver(AGENT, decodeURIComponent(parts.at(-2) ?? ''), content, {
      unsigned: { transaction_id: parts.at(-1) },
    })
    return Response.json({ event_id: `$${this.count}` })
  }

  private async manageLeave(request: Request, path: string): Promise<Response> {
    const body = (await request.json().catch(() => ({}))) as Json
    const parts = path.split('/')
    const named = ['cancel', 'restart', 'send'].includes(parts.at(-1) ?? '')
    const action = named ? parts.at(-1) : body.action
    const delayId = parts.at(named ? -2 : -1) ?? ''
    if (!this.scheduled.has(delayId)) {
      return Response.json({ errcode: 'M_NOT_FOUND', error: 'Gone' }, { status: 404 })
    }
    if (action === 'cancel' && this.failCancels > 0) {
      this.failCancels--
      return Response.json({ errcode: 'M_UNKNOWN', error: 'Trouble' }, { status: 502 })
    }
    if (action !== 'restart') {
      this.scheduled.delete(delayId)
      this.requests.push(`${action} leave`)
    }
    return Response.json({})
  }
}

const cleanups: (() => unknown)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

function setUp(options: Partial<MatrixCallOptions> = {}) {
  const server = new FakeHomeserver()
  cleanups.push(() => server.close())
  const joined: CallParticipant[] = []
  const left: CallParticipant[] = []
  const keys: MediaKey[] = []
  const failures: Error[] = []
  const call: MatrixCall = createMatrixCall({
    credentials: {
      homeserverUrl: server.url,
      userId: AGENT,
      deviceId: 'WORKER',
      accessToken: TOKEN,
      roomId: ROOM,
    },
    memberId: crypto.randomUUID(),
    transport: TRANSPORT,
    onParticipantJoined: (participant) => joined.push(participant),
    onParticipantLeft: (participant) => left.push(participant),
    onMediaKey: (key) => keys.push(key),
    onFailed: (error) => failures.push(error),
    startTimeoutMs: 5_000,
    ...options,
  })
  cleanups.push(() => call.stop())
  return { server, call, joined, left, keys, failures }
}

async function until(condition: () => boolean, timeoutMs = 8_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${condition}`)
    await Bun.sleep(10)
  }
}

const times = (requests: string[], name: string) => requests.filter((r) => r === name).length

describe('starting', () => {
  test('a revoked token is reported at once, not at the time limit', async () => {
    const { server, call } = setUp({ startTimeoutMs: 60_000 })
    server.tokenRevoked = true
    await expect(call.start()).rejects.toThrow('refused the Matrix access token')
  })

  test('a homeserver that never answers the sync hits the time limit and is left alone', async () => {
    const { server, call } = setUp({ startTimeoutMs: 700 })
    server.syncHangs = true
    await expect(call.start()).rejects.toThrow('did not start within 700 ms')
    await call.stop()
    const asked = server.requests.length
    server.syncHangs = false
    await Bun.sleep(500)
    expect(server.requests).toHaveLength(asked)
  })

  test('a room without encryption is refused: the keys would travel in the clear', async () => {
    const { server, call } = setUp()
    server.encrypted = false
    await expect(call.start()).rejects.toThrow('not encrypted')
  })

  test('stopping halfway, twice, ends the start and leaves no sync behind', async () => {
    for (const delay of [0, 5, 40]) {
      const { server, call } = setUp()
      server.syncHangs = true
      const starting = call.start().catch((error: Error) => error.message)
      await Bun.sleep(delay)
      await Promise.all([call.stop(), call.stop()])
      expect(await starting).toBe('The Matrix client was stopped')
      const asked = server.requests.length
      server.syncHangs = false
      await Bun.sleep(300)
      expect(server.requests).toHaveLength(asked)
    }
  })
})

describe('who is in the call', () => {
  test('reports the student with the time of the presence, and the departure', async () => {
    const { server, call, joined, left } = setUp()
    await call.start()
    const presenceAt = Date.now() - 4_000
    server.presence(STUDENT, 'PHONE', 'm1', 'join', presenceAt)
    await until(() => joined.length === 1)
    expect(joined).toEqual([
      {
        livekitIdentity: callMemberIdentity(STUDENT, 'm1'),
        userId: STUDENT,
        deviceId: 'PHONE',
        presenceAt,
      },
    ])
    // Sent again by a page that saw MoniBot return: still the same arrival.
    server.presence(STUDENT, 'PHONE', 'm1')
    server.presence(STUDENT, 'PHONE', 'm1', 'leave')
    await until(() => left.length === 1)
    expect(joined).toHaveLength(1)
    expect(left[0]).toBe(joined[0])
  })

  test('ignores strangers to the room and a killed worker of our own account', async () => {
    const { server, call, joined } = setUp()
    await call.start()
    await call.join()
    server.presence('@stranger:test', 'LAPTOP', 'm0')
    server.presence(AGENT, 'OLDWORKER', 'm2')
    server.presence(STUDENT, 'PHONE', 'm1')
    await until(() => times(server.requests, 'presence') === 2)
    await Bun.sleep(300)
    expect(joined.map(({ deviceId }) => deviceId)).toEqual(['PHONE'])
    expect(times(server.requests, 'presence')).toBe(2)
  }, 10_000)
})

describe('our presence', () => {
  test('is sent once more per new device, and then the automatic leave is renewed', async () => {
    const { server, call } = setUp()
    await call.start()
    server.presence(STUDENT, 'EARLY', 'm0')
    await Bun.sleep(200)
    await call.join()
    // EARLY was there before our presence, which is encrypted for it already.
    expect(times(server.requests, 'presence')).toBe(1)

    server.presence(STUDENT, 'LATE', 'm1')
    await until(() => times(server.requests, 'schedule leave') === 2)
    const calls = server.requests.filter((r) => r !== 'sync' && r !== 'presence stored')
    expect(calls).toEqual([
      'schedule leave',
      'presence',
      'presence',
      'cancel leave',
      'schedule leave',
    ])

    server.presence(STUDENT, 'LATE', 'm1')
    await Bun.sleep(300)
    expect(times(server.requests, 'presence')).toBe(2)
  }, 10_000)

  test('is retried when the homeserver refuses it', async () => {
    const { server, call } = setUp()
    await call.start()
    await call.join()
    server.failSends = 1
    server.presence(STUDENT, 'LATE', 'm1')
    await until(() => times(server.requests, 'presence') === 2)
    expect(times(server.requests, 'refused presence')).toBe(1)
  }, 10_000)

  test('has its automatic leave renewed even when the first attempt is refused', async () => {
    const { server, call } = setUp()
    await call.start()
    await call.join()
    server.failCancels = 1
    server.presence(STUDENT, 'LATE', 'm1')
    await until(() => times(server.requests, 'schedule leave') === 2)
    expect(times(server.requests, 'presence')).toBe(2)
  }, 10_000)

  test('is withdrawn on stop even after the SDK gave up on it', async () => {
    const { server, call, failures } = setUp()
    await call.start()
    await call.join()
    server.refuseLeaves = true
    server.presence(STUDENT, 'LATE', 'm1')
    await until(() => failures.length > 0)
    expect(server.scheduled.size).toBe(0)
    const sent = times(server.requests, 'presence stored')
    await call.stop()
    expect(times(server.requests, 'presence stored')).toBe(sent + 1)
  }, 10_000)

  test('never lands after the leave when the call ends while it is being sent', async () => {
    const { server, call } = setUp()
    await call.start()
    await call.join()
    let release = () => {}
    server.holdSend = new Promise((resolve) => {
      release = resolve
    })
    server.presence(STUDENT, 'LATE', 'm1')
    await until(() => times(server.requests, 'presence') === 2)
    const stopped = call.stop()
    await Bun.sleep(100)
    expect(times(server.requests, 'send leave')).toBe(0)
    release()
    await stopped
    const ending = server.requests.filter((r) => r.endsWith('leave') || r === 'presence stored')
    expect(ending.at(-1)).toBe('send leave')
    expect(server.scheduled.size).toBe(0)
  }, 10_000)
})

test('our own media key comes with our LiveKit identity', async () => {
  const { call, keys } = setUp()
  await call.start()
  await call.join()
  await until(() => keys.length > 0)
  expect(keys).toHaveLength(1)
  expect(keys[0]).toMatchObject({ participantIdentity: call.livekitIdentity, index: 0 })
  expect(keys[0]?.key).toHaveLength(32)
})

test('a token revoked during the call is reported once it is running', async () => {
  const { server, call, failures } = setUp()
  await call.start()
  await call.join()
  server.tokenRevoked = true
  server.presence(STUDENT, 'PHONE', 'm1')
  await until(() => failures.length > 0)
  expect(failures[0]?.message).toContain('refused the Matrix access token')
}, 10_000)

test('nothing the SDK logs carries a token, a key or an address', async () => {
  const level = process.env.LOG_LEVEL
  process.env.LOG_LEVEL = 'debug'
  cleanups.push(() => {
    if (level === undefined) delete process.env.LOG_LEVEL
    else process.env.LOG_LEVEL = level
  })
  const written: string[] = []
  const methods = ['log', 'info', 'debug', 'trace', 'warn', 'error'] as const
  for (const method of methods) {
    const spy = spyOn(console, method).mockImplementation((...parts) => {
      written.push(parts.map((part) => Bun.inspect(part)).join(' '))
    })
    cleanups.push(() => spy.mockRestore())
  }
  const { server, call, keys } = setUp()
  await call.start()
  await call.join()
  await until(() => keys.length > 0)
  const child = sdkLogger.getChild('[child]')
  child.debug('debug', TOKEN)
  child.error(
    'failed',
    { access_token: TOKEN, media_key: 'k' },
    new Error(`GET ${server.url}/sync?access_token=${TOKEN}`)
  )
  const output = written.join('\n')
  expect(output).toContain('failed')
  expect(output).not.toContain(TOKEN)
  expect(output).not.toContain('media_key')
  expect(output).not.toContain(Buffer.from(keys[0]?.key ?? []).toString('base64'))
})
