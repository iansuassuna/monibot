import { createLogger } from '@monibot/logger'
import type { MatrixCallCredentials } from '@monibot/types'
import type { MatrixEvent } from 'matrix-js-sdk'
import type { ClientWidgetApi, IRoomEvent } from 'matrix-widget-api'
import { elementCallWidgetUrl } from './widget-url'

const logger = createLogger('ElementCallHost')

type CallCredentials = Omit<MatrixCallCredentials, 'callPassword'> &
  Partial<Pick<MatrixCallCredentials, 'callPassword'>>

export interface ElementCallHostHandlers {
  /** The student is in the call, no longer in its lobby. */
  onJoin?: () => void
  /** The student hung up or Element Call closed itself. */
  onHangup: () => void
}

export interface ElementCallHostOptions {
  /**
   * For an encrypted room: the Matrix client encrypts, with its keys only in memory. The device
   * of the credentials is then good for a single start, since a second one would have other keys.
   */
  encrypted?: boolean
}

/**
 * Element Call actions the host answers (Element Web's names). Unanswered, Element Call logs an
 * error for each and keeps waiting.
 */
const HANGUP_ACTIONS = ['im.vector.hangup', 'io.element.close'] as const
const JOIN_ACTION = 'io.element.join'
const DEVICE_MUTE_ACTION = 'io.element.device_mute'

type ToDeviceMessage = Parameters<ClientWidgetApi['feedToDevice']>[0]

/**
 * Hosts Element Call in `iframe` as a widget (the way Element Web embeds it): a Matrix client
 * logged in with the student's session credentials carries out the widget's requests, and the
 * room's events flow back into it. The heavy Matrix SDK is loaded here, on demand.
 *
 * `signal` cancels a start still in progress, which then leaves nothing running. It acts before the
 * widget API is attached: an attached `ClientWidgetApi` keeps listening to the iframe after `stop()`
 * (it would then report a missing `contentLoaded` for every reload of the iframe).
 *
 * @returns stop function: detaches the widget and stops the Matrix client.
 */
export async function startElementCallHost(
  iframe: HTMLIFrameElement,
  credentials: CallCredentials,
  handlers: ElementCallHostHandlers,
  signal: AbortSignal,
  { encrypted = false }: ElementCallHostOptions = {}
): Promise<() => void> {
  const noop = () => undefined
  const [
    { ClientEvent, createClient, MatrixEventEvent, MemoryCryptoStore, RoomStateEvent },
    { ClientWidgetApi, Widget },
    driver,
  ] = await Promise.all([
    import('matrix-js-sdk'),
    import('matrix-widget-api'),
    import('./widget-driver'),
  ])
  if (signal.aborted) return noop

  const client = createClient({
    baseUrl: credentials.homeserverUrl,
    accessToken: credentials.accessToken,
    userId: credentials.userId,
    deviceId: credentials.deviceId,
    // The default store is IndexedDB, which sometimes fails to open and has nothing to migrate.
    ...(encrypted ? { cryptoStore: new MemoryCryptoStore() } : {}),
  })
  const prepared = new Promise<void>((resolve) => {
    client.on(ClientEvent.Sync, (state) => {
      if (state === 'PREPARED') resolve()
    })
  })
  const aborted = new Promise<void>((resolve) => {
    signal.addEventListener('abort', () => resolve(), { once: true })
  })
  const stopClient = () => {
    client.stopClient()
    client.removeAllListeners()
  }
  try {
    if (encrypted) await client.initRustCrypto({ useIndexedDB: false })
    // Never stopped while startClient() is pending: it would go on to sync all the same.
    if (!signal.aborted) await client.startClient({ initialSyncLimit: 20 })
    await Promise.race([prepared, aborted])
  } catch (error) {
    stopClient()
    if (signal.aborted) return noop
    throw error
  }
  if (signal.aborted) {
    stopClient()
    return noop
  }

  const widgetId = `monibot-call-${credentials.deviceId}`
  const url = elementCallWidgetUrl({
    elementCallUrl: credentials.elementCallUrl,
    widgetId,
    parentUrl: window.location.href,
    roomId: credentials.roomId,
    userId: credentials.userId,
    deviceId: credentials.deviceId,
    homeserverUrl: credentials.homeserverUrl,
    callPassword: credentials.callPassword,
  })
  const widget = new Widget({
    id: widgetId,
    creatorUserId: credentials.userId,
    type: 'm.custom',
    url,
    // Element Call announces itself with content_loaded once its theme is applied.
    waitForIframeLoad: false,
  })
  const widgetDriver = new driver.ElementCallWidgetDriver(client, credentials.roomId)
  const api = new ClientWidgetApi(widget, iframe, widgetDriver)
  api.setViewedRoomId(credentials.roomId)

  for (const action of HANGUP_ACTIONS) {
    api.on(`action:${action}`, (event: CustomEvent) => {
      event.preventDefault()
      api.transport.reply(event.detail, {})
      handlers.onHangup()
    })
  }
  api.on(`action:${JOIN_ACTION}`, (event: CustomEvent) => {
    event.preventDefault()
    api.transport.reply(event.detail, {})
    handlers.onJoin?.()
  })
  // Element Call reports its mute state; echoing it back acknowledges it unchanged.
  api.on(`action:${DEVICE_MUTE_ACTION}`, (event: CustomEvent) => {
    event.preventDefault()
    api.transport.reply(event.detail, event.detail.data)
  })

  const inRoom = (roomId: string | undefined) => roomId === credentials.roomId
  const feedEvent = (event: MatrixEvent) => {
    void api.feedEvent(event.getEffectiveEvent() as IRoomEvent).catch(() => undefined)
  }
  client.on(ClientEvent.Event, (event) => {
    if (!inRoom(event.getRoomId())) return
    if (encrypted && event.isEncrypted()) void client.decryptEventIfNeeded(event)
    else feedEvent(event)
  })
  client.on(RoomStateEvent.Events, (event) => {
    if (inRoom(event.getRoomId())) {
      void api.feedStateUpdate(event.getEffectiveEvent() as IRoomEvent).catch(() => undefined)
    }
  })
  if (encrypted) {
    const fed = new WeakSet<MatrixEvent>()
    client.on(MatrixEventEvent.Decrypted, (event) => {
      if (!inRoom(event.getRoomId()) || event.isDecryptionFailure() || fed.has(event)) return
      fed.add(event)
      feedEvent(event)
      widgetDriver.answerPresence(event).catch((error: unknown) => {
        logger.warn("The student's presence was not sent again", { error: String(error) })
      })
    })
    client.on(ClientEvent.ReceivedToDeviceMessage, ({ message, encryptionInfo }) => {
      void api
        .feedToDevice(message as ToDeviceMessage, encryptionInfo !== null)
        .catch(() => undefined)
    })
  } else {
    client.on(ClientEvent.ToDeviceEvent, (event) => {
      void api
        .feedToDevice(event.getEffectiveEvent() as ToDeviceMessage, event.isEncrypted())
        .catch(() => undefined)
    })
  }

  // The LiveKit SDK in Element Call disconnects on `beforeunload`, so the server publishes the
  // student's leave while the page is still waiting for the next document. If that leave reached
  // Element Call, it would join again, and nobody would take that membership back.
  const stopSync = () => client.stopClient()
  window.addEventListener('beforeunload', stopSync)

  iframe.src = url
  return () => {
    window.removeEventListener('beforeunload', stopSync)
    api.stop()
    api.removeAllListeners()
    stopClient()
  }
}
