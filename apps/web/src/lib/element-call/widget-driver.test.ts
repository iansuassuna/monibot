import { afterEach, describe, expect, setSystemTime, test } from 'bun:test'
import { ClientEvent, createClient, type MatrixClient } from 'matrix-js-sdk'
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
function connect({ rooms = {}, stickyEvents = true, sendError }: HomeserverOptions = {}) {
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
      if (sendError) {
        return Response.json({ errcode: sendError.errcode }, { status: sendError.status })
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
