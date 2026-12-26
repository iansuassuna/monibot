import { afterEach, describe, expect, setSystemTime, test } from 'bun:test'
import {
  ClientEvent,
  createClient,
  type MatrixClient,
  MatrixEvent,
  MemoryCryptoStore,
  type ReceivedToDeviceMessage,
} from 'matrix-js-sdk'
import { ElementCallWidgetDriver } from './widget-driver'

const ROOM = '!sessao:localhost'
const OTHER_ROOM = '!outra:localhost'
const MEMBER = 'm.rtc.member'
const HOUR_MS = 3_600_000

const stickyMember = (eventId: string, sender: string) => ({
  type: MEMBER,
  event_id: eventId,
  sender,
  origin_server_ts: Date.now(),
  content: { msc4354_sticky_key: `chave-de-${sender}`, member: { membership: 'join' } },
  msc4354_sticky: { duration_ms: HOUR_MS },
  unsigned: { msc4354_sticky_duration_ttl_ms: HOUR_MS },
})
type StickyMember = ReturnType<typeof stickyMember>

const joinedRoom = (timeline: StickyMember[], stickySection: StickyMember[]) => ({
  timeline: { events: timeline, limited: false, prev_batch: 'antes' },
  state: { events: [] },
  msc4354_sticky: { events: stickySection },
})

interface HomeserverOptions {
  rooms?: Record<string, ReturnType<typeof joinedRoom>>
  stickyEvents?: boolean
  sendError?: { status: number; errcode: string }
}

const clients: MatrixClient[] = []

afterEach(() => {
  setSystemTime()
  for (const client of clients.splice(0)) client.stopClient()
})

/** The real SDK client against an in-memory homeserver, so the assertions see the HTTP requests. */
function connect(options: HomeserverOptions = {}) {
  const { rooms = {}, stickyEvents = true } = options
  const sends: { url: URL; body: unknown }[] = []
  const fetchFn = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input)
    if (url.pathname.endsWith('/versions')) {
      return Response.json({
        versions: ['v1.11'],
        unstable_features: { 'org.matrix.msc4140': true, 'org.matrix.msc4354': stickyEvents },
      })
    }
    if (url.pathname.endsWith('/sync')) {
      if (!url.searchParams.has('since')) {
        return Response.json({ next_batch: 'lote-1', rooms: { join: rooms } })
      }
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
      })
    }
    const delayed = url.pathname.includes('/delayed_event/')
    if (delayed || url.pathname.includes('/send/')) {
      sends.push({ url, body: JSON.parse(String(init?.body)) })
      if (options.sendError) {
        const { errcode, status } = options.sendError
        return Response.json({ errcode }, { status })
      }
      return Response.json(delayed ? { delay_id: 'atraso-1' } : { event_id: '$enviado' })
    }
    return Response.json({})
  }
  const client = createClient({
    baseUrl: 'http://homeserver.test',
    accessToken: 'token-de-teste',
    userId: '@aluno:localhost',
    deviceId: 'DEVICE',
    fetchFn: fetchFn as typeof fetch,
  })
  clients.push(client)
  return { client, driver: new ElementCallWidgetDriver(client, ROOM), sends }
}

async function sync(client: MatrixClient) {
  const prepared = new Promise<void>((resolve) => {
    client.on(ClientEvent.Sync, (state) => {
      if (state === 'PREPARED') resolve()
    })
  })
  await client.startClient()
  await prepared
}

describe('ElementCallWidgetDriver sticky events', () => {
  test('returns the sticky events of the session room and of no other room', async () => {
    const { client, driver } = connect({
      rooms: {
        [ROOM]: joinedRoom([], [stickyMember('$sessao', '@monibot:localhost')]),
        [OTHER_ROOM]: joinedRoom([], [stickyMember('$outra', '@outro:localhost')]),
      },
    })
    await sync(client)

    const [event, ...rest] = await driver.readStickyEvents(ROOM)

    expect(rest).toEqual([])
    // Element Call's SDK drops a sticky event without the room or the duration.
    expect(event).toMatchObject({
      event_id: '$sessao',
      room_id: ROOM,
      msc4354_sticky: { duration_ms: HOUR_MS },
    })
    expect(client.getRoom(OTHER_ROOM)).not.toBeNull()
    expect(await driver.readStickyEvents(OTHER_ROOM)).toEqual([])
  })

  test('a reload of Element Call does not give an old sticky event its full lifetime back', async () => {
    const { client, driver } = connect({
      rooms: { [ROOM]: joinedRoom([], [stickyMember('$sessao', '@monibot:localhost')]) },
    })
    await sync(client)

    setSystemTime(Date.now() + 50 * 60_000)
    const [event] = await driver.readStickyEvents(ROOM)

    const ttl = event?.unsigned?.msc4354_sticky_duration_ttl_ms
    expect(ttl).toBeGreaterThan(9 * 60_000)
    expect(ttl).toBeLessThanOrEqual(10 * 60_000)
  })

  // The host feeds the widget from ClientEvent.Event alone, so it depends on the SDK for this.
  test('the client announces each sticky event once, whichever sync section brings it', async () => {
    const both = stickyMember('$nas-duas', '@monibot:localhost')
    const { client } = connect({
      rooms: { [ROOM]: joinedRoom([both], [both, stickyMember('$so-na-secao', '@b:localhost')]) },
    })
    const announced: (string | undefined)[] = []
    client.on(ClientEvent.Event, (event) => {
      if (event.getType() === MEMBER) announced.push(event.getId())
    })
    await sync(client)

    expect(announced.sort()).toEqual(['$nas-duas', '$so-na-secao'])
  })

  test('a delayed leave keeps the delay and the sticky duration apart', async () => {
    const { driver, sends } = connect()

    const sent = await driver.sendDelayedStickyEvent(8_000, HOUR_MS, MEMBER, {}, ROOM)

    expect(sent).toEqual({ roomId: ROOM, delayId: 'atraso-1' })
    expect(sends.map(({ body }) => body)).toEqual([
      { delay_ms: 8_000, 'org.matrix.msc4354.sticky_duration_ms': HOUR_MS, content: {} },
    ])
  })

  test('a send without a room goes to the session room, and one to another room is refused', async () => {
    const { driver, sends } = connect()

    await driver.sendStickyEvent(HOUR_MS, MEMBER, {})
    const url = sends[0]?.url
    expect(decodeURIComponent(url?.pathname ?? '')).toContain(`/rooms/${ROOM}/send/${MEMBER}/`)
    expect(url?.searchParams.get('org.matrix.msc4354.sticky_duration_ms')).toBe(String(HOUR_MS))

    // Called outside `expect` so that a synchronous throw, which leaves Element Call without an
    // answer, fails the test.
    const sticky = driver.sendStickyEvent(HOUR_MS, MEMBER, {}, OTHER_ROOM)
    await expect(sticky).rejects.toThrow()
    const delayed = driver.sendDelayedStickyEvent(8_000, HOUR_MS, MEMBER, {}, OTHER_ROOM)
    await expect(delayed).rejects.toThrow()
    expect(sends).toHaveLength(1)
  })

  test('a homeserver refusal rejects with the error code Element Call reads', async () => {
    const { driver } = connect({ sendError: { status: 403, errcode: 'M_FORBIDDEN' } })

    const error: unknown = await driver
      .sendStickyEvent(HOUR_MS, MEMBER, {}, ROOM)
      .catch((reason: unknown) => reason)

    expect(driver.processError(error)).toMatchObject({
      matrix_api_error: { http_status: 403, response: { errcode: 'M_FORBIDDEN' } },
    })
  })

  test('without sticky events on the homeserver, the send is refused instead of going out plain', async () => {
    const { driver, sends } = connect({ stickyEvents: false })

    await expect(driver.sendStickyEvent(HOUR_MS, MEMBER, {}, ROOM)).rejects.toThrow()
    await expect(driver.sendDelayedStickyEvent(8_000, HOUR_MS, MEMBER, {}, ROOM)).rejects.toThrow()
    expect(sends).toEqual([])
  })
})

const STUDENT = '@aluno:localhost'
const BOT = '@monibot-chamada:localhost'
const KEY_TYPE = 'm.rtc.encryption_key'
const KEY = { media_key: { index: 0, key: 'chave-secreta' } }

type Json = Record<string, unknown>
type PerDevice = Record<string, Record<string, Json>>

/** The key directory and to-device mailboxes of a homeserver, for real encrypted clients. */
function encryptedHomeserver() {
  const deviceKeys: PerDevice = {}
  const oneTimeKeys = new Map<string, [string, unknown][]>()
  const mailboxes = new Map<string, Json[]>()
  const wake = new Map<string, () => void>()
  const sent: { type: string; body: string; recipients: string[] }[] = []

  const respond = (path: string, body: Json, address: string, userId: string, deviceId: string) => {
    if (path.endsWith('/keys/upload')) {
      if (body.device_keys) {
        deviceKeys[userId] = { ...deviceKeys[userId], [deviceId]: body.device_keys as Json }
      }
      const keys = [
        ...(oneTimeKeys.get(address) ?? []),
        ...Object.entries(body.one_time_keys ?? {}),
      ]
      oneTimeKeys.set(address, keys)
      return { one_time_key_counts: { signed_curve25519: keys.length } }
    }
    if (path.endsWith('/keys/query')) return { device_keys: deviceKeys, failures: {} }
    if (path.endsWith('/keys/claim')) {
      const claimed = Object.entries(body.one_time_keys as PerDevice).map(([user, devices]) => [
        user,
        Object.fromEntries(
          Object.keys(devices).map((device) => {
            const key = oneTimeKeys.get(`${user}/${device}`)?.shift()
            return [device, key ? Object.fromEntries([key]) : {}]
          })
        ),
      ])
      return { one_time_keys: Object.fromEntries(claimed), failures: {} }
    }
    const [, type] = path.match(/\/sendToDevice\/([^/]+)\//) ?? []
    if (type) {
      const recipients: string[] = []
      for (const [user, devices] of Object.entries(body.messages as PerDevice)) {
        for (const [device, content] of Object.entries(devices)) {
          const to = `${user}/${device}`
          recipients.push(to)
          mailboxes.set(to, [...(mailboxes.get(to) ?? []), { type, sender: userId, content }])
          wake.get(to)?.()
        }
      }
      sent.push({ type: decodeURIComponent(type), body: JSON.stringify(body), recipients })
    }
    return {}
  }

  const connectDevice = async (userId: string, deviceId: string) => {
    const address = `${userId}/${deviceId}`
    const fetchFn = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input)
      if (url.pathname.endsWith('/versions')) return Response.json({ versions: ['v1.11'] })
      if (url.pathname.endsWith('/sync')) {
        if (url.searchParams.has('since') && !mailboxes.get(address)?.length) {
          await new Promise<void>((resolve, reject) => {
            wake.set(address, resolve)
            init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
          })
        }
        const events = mailboxes.get(address) ?? []
        mailboxes.delete(address)
        return Response.json({ next_batch: 'lote', to_device: { events } })
      }
      const body = init?.body ? JSON.parse(String(init.body)) : {}
      return Response.json(respond(url.pathname, body, address, userId, deviceId))
    }
    const client = createClient({
      baseUrl: 'http://homeserver.test',
      accessToken: 'token-de-teste',
      userId,
      deviceId,
      cryptoStore: new MemoryCryptoStore(),
      fetchFn: fetchFn as typeof fetch,
    })
    clients.push(client)
    await client.initRustCrypto({ useIndexedDB: false })
    const received: ReceivedToDeviceMessage[] = []
    client.on(ClientEvent.ReceivedToDeviceMessage, (message) => received.push(message))
    await sync(client)
    await until(() => deviceKeys[userId]?.[deviceId] && oneTimeKeys.get(address)?.length)
    return { client, received }
  }
  return { connectDevice, sent }
}

async function until(condition: () => unknown) {
  const deadline = Date.now() + 3_000
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('Condition not met in time')
    await Bun.sleep(5)
  }
}

describe('ElementCallWidgetDriver call keys', () => {
  test('a key reaches each device of the call encrypted, and only they can read it', async () => {
    const { connectDevice, sent } = encryptedHomeserver()
    const first = await connectDevice(BOT, 'BOT1')
    const second = await connectDevice(BOT, 'BOT2')
    const { client } = await connectDevice(STUDENT, 'ALUNO')
    await client.getCrypto()?.getUserDeviceInfo([BOT], true)
    const driver = new ElementCallWidgetDriver(client, ROOM)

    await driver.sendToDevice(KEY_TYPE, true, { [BOT]: { BOT1: KEY, BOT2: { ...KEY, extra: 1 } } })
    await until(() => first.received.length && second.received.length)

    expect(first.received[0]).toMatchObject({
      message: { type: KEY_TYPE, content: KEY },
      encryptionInfo: { sender: STUDENT, senderDevice: 'ALUNO' },
    })
    expect(second.received[0]?.message.content).toMatchObject({ extra: 1 })
    expect(sent.every(({ type }) => type === 'm.room.encrypted')).toBe(true)
    expect(JSON.stringify(sent)).not.toContain('chave-secreta')
  })

  test('the same key for every device ("*") goes out encrypted for each of them', async () => {
    const { connectDevice, sent } = encryptedHomeserver()
    await connectDevice(BOT, 'BOT1')
    await connectDevice(BOT, 'BOT2')
    const { client } = await connectDevice(STUDENT, 'ALUNO')

    await new ElementCallWidgetDriver(client, ROOM).sendToDevice(KEY_TYPE, true, {
      [BOT]: { '*': KEY },
    })
    await until(() => sent.length)

    expect(sent.map(({ recipients }) => recipients.sort())).toEqual([
      [`${BOT}/BOT1`, `${BOT}/BOT2`],
    ])
  })

  test('a key never goes out in the clear', async () => {
    const { connectDevice, sent } = encryptedHomeserver()
    const { client } = await connectDevice(STUDENT, 'ALUNO')
    const driver = new ElementCallWidgetDriver(client, ROOM)
    const withoutEncryption = connect().driver
    const to = { [BOT]: { BOT1: KEY } }

    await expect(driver.sendToDevice(KEY_TYPE, false, to)).rejects.toThrow()
    const olderType = driver.sendToDevice('io.element.call.encryption_keys', false, to)
    await expect(olderType).rejects.toThrow()
    await expect(withoutEncryption.sendToDevice(KEY_TYPE, true, to)).rejects.toThrow()
    expect(sent).toEqual([])
  })
})

describe('ElementCallWidgetDriver presence sent again', () => {
  const join = { msc4354_sticky_key: 'eu', member: { id: 'eu', membership: 'join' } }
  const leave = { msc4354_sticky_key: 'eu', member: { id: 'eu', membership: 'leave' } }
  const presenceOf = (deviceId: string, { sender = BOT, membership = 'join' } = {}) =>
    new MatrixEvent({
      type: MEMBER,
      sender,
      room_id: ROOM,
      content: { member: { device_id: deviceId, membership } },
    })

  test('once for each new device, with the last content and lifetime', async () => {
    const { driver, sends } = connect()
    await driver.sendStickyEvent(HOUR_MS, MEMBER, join)
    // The call notification is sticky too, and would ring again.
    await driver.sendStickyEvent(30_000, 'm.rtc.notification', { ring: true })
    sends.length = 0

    await driver.answerPresence(presenceOf('BOT1'))
    await driver.answerPresence(presenceOf('BOT1'))
    expect(sends.map(({ body }) => body)).toEqual([join])
    expect(decodeURIComponent(sends[0]?.url.pathname ?? '')).toContain(`/send/${MEMBER}/`)
    expect(sends[0]?.url.searchParams.get('org.matrix.msc4354.sticky_duration_ms')).toBe(
      String(HOUR_MS)
    )

    await driver.answerPresence(presenceOf('BOT2'))
    expect(sends).toHaveLength(2)
  })

  test('not for a departure, for our own presence, or for a malformed one', async () => {
    const { driver, sends } = connect()
    await driver.sendStickyEvent(HOUR_MS, MEMBER, join)
    sends.length = 0

    await driver.answerPresence(presenceOf('BOT1', { membership: 'leave' }))
    await driver.answerPresence(presenceOf('OUTRO', { sender: STUDENT }))
    await driver.answerPresence(new MatrixEvent({ type: MEMBER, sender: BOT, content: {} }))
    await driver.answerPresence(
      new MatrixEvent({ type: MEMBER, sender: BOT, content: { member: null } })
    )
    expect(sends).toEqual([])
  })

  test('never after the student left, by either way Element Call leaves', async () => {
    const explicit = connect()
    await explicit.driver.sendStickyEvent(HOUR_MS, MEMBER, join)
    await explicit.driver.sendStickyEvent(HOUR_MS, MEMBER, leave)
    explicit.sends.length = 0
    await explicit.driver.answerPresence(presenceOf('BOT1'))
    expect(explicit.sends).toEqual([])

    const scheduled = connect()
    await scheduled.driver.sendStickyEvent(HOUR_MS, MEMBER, join)
    await scheduled.driver.sendScheduledDelayedEvent('atraso-1')
    scheduled.sends.length = 0
    await scheduled.driver.answerPresence(presenceOf('BOT1'))
    expect(scheduled.sends).toEqual([])
  })

  test('not after the homeserver published the leave, unless the student joined again', async () => {
    const { driver, sends } = connect()
    const ownLeave = new MatrixEvent({ type: MEMBER, sender: STUDENT, content: leave })
    await driver.sendStickyEvent(HOUR_MS, MEMBER, join)
    await driver.answerPresence(ownLeave)
    sends.length = 0
    await driver.answerPresence(presenceOf('BOT1'))
    expect(sends).toEqual([])

    const again = { msc4354_sticky_key: 'de-novo', member: { id: 'de-novo', membership: 'join' } }
    await driver.sendStickyEvent(HOUR_MS, MEMBER, again)
    await driver.answerPresence(ownLeave)
    sends.length = 0
    await driver.answerPresence(presenceOf('BOT2'))
    expect(sends.map(({ body }) => body)).toEqual([again])
  })

  test('not when the join itself was refused', async () => {
    const options: HomeserverOptions = { sendError: { status: 403, errcode: 'M_FORBIDDEN' } }
    const { driver, sends } = connect(options)
    await expect(driver.sendStickyEvent(HOUR_MS, MEMBER, join)).rejects.toThrow()
    options.sendError = undefined
    sends.length = 0

    await driver.answerPresence(presenceOf('BOT1'))
    expect(sends).toEqual([])
  })

  test('a failed send is tried again on the next presence of that device', async () => {
    const options: HomeserverOptions = {}
    const { driver, sends } = connect(options)
    await driver.sendStickyEvent(HOUR_MS, MEMBER, join)
    options.sendError = { status: 403, errcode: 'M_FORBIDDEN' }
    await expect(driver.answerPresence(presenceOf('BOT1'))).rejects.toThrow()

    options.sendError = undefined
    sends.length = 0
    await driver.answerPresence(presenceOf('BOT1'))
    expect(sends).toHaveLength(1)
  })
})
