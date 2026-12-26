import { createLogger } from '@monibot/logger'
import type { StudentCallCredentials } from '@monibot/types'
import type { MatrixEvent } from 'matrix-js-sdk'
import type { ClientWidgetApi, IRoomEvent, WidgetApiAction } from 'matrix-widget-api'
import {
  type ElementCallTheme,
  type ElementCallTransportLike,
  joinElementCallWithMic,
  sendElementCallTheme,
} from './call-bridge'
import { elementCallWidgetUrl } from './widget-url'

const logger = createLogger('ElementCallHost')

export interface ElementCallHostHandlers {
  /** The student is in the call, no longer in its lobby. */
  onJoin?: () => void
  /** The student hung up or Element Call closed itself. */
  onHangup: () => void
}

export interface ElementCallHostOptions {
  /** Initial Compound theme (`light` or `dark`) applied via URL fragment before iframe load. */
  theme?: ElementCallTheme
  /**
   * Non-default `MediaDeviceInfo.label` chosen in MoniBot's lobby. When non-empty, Element Call
   * starts with `preload=true` and receives `io.element.join` + unmute guard once ready.
   */
  preferredAudioDeviceLabel?: string | null
}

/** Active controller returned by `startElementCallHost`. */
export interface ElementCallHostHandle {
  /** Detaches the widget API and stops the Matrix client. */
  stop: () => void
  /** Switches Element Call's Compound theme live without reloading the iframe. */
  setTheme: (theme: ElementCallTheme) => void
}
/**
 * Element Call actions the host answers (Element Web's names). Unanswered, Element Call logs an
 * error for each and keeps waiting.
 */
const HANGUP_ACTIONS = ['im.vector.hangup', 'io.element.close'] as const
const JOIN_ACTION = 'io.element.join'
const DEVICE_MUTE_ACTION = 'io.element.device_mute'

type ToDeviceMessage = Parameters<ClientWidgetApi['feedToDevice']>[0]

/** Normalizes an optional device label so blank strings behave like the system default (`null`). */
export function normalizePreferredAudioDeviceLabel(label?: string | null): string | null {
  if (typeof label !== 'string') return null
  const trimmed = label.trim()
  return trimmed.length > 0 ? trimmed : null
}

export interface ReadyBridgeApiLike {
  readonly transport: {
    send: (action: WidgetApiAction, data: Record<string, unknown>) => Promise<unknown>
  }
  once: (event: 'ready', listener: () => void) => unknown
}

/**
 * Wires live theme switching and `preload=true` microphone joining onto a `ClientWidgetApi`-like
 * bridge.
 *
 * `ClientWidgetApi` starts its `PostmessageTransport` in the constructor (setting `transport.ready`
 * before `iframe.src` even loads), so readiness is signified exclusively by the `'ready'` event
 * emitted after `content_loaded` and capability negotiation. Theme updates requested earlier are
 * queued and flushed once `'ready'` fires, along with `io.element.join` when `preload=true`.
 */
export function createWidgetBridgeController(
  api: ReadyBridgeApiLike,
  preferredAudioDeviceLabel: string | null,
  onError?: (context: string, error: unknown) => void
): { setTheme: (theme: ElementCallTheme) => void; dispose: () => void } {
  let stopped = false
  let widgetReady = false
  let pendingTheme: ElementCallTheme | null = null
  const transport: ElementCallTransportLike = {
    send: (action, data) => api.transport.send(action as WidgetApiAction, data),
  }

  const dispatchTheme = (theme: ElementCallTheme) => {
    if (stopped) return
    void sendElementCallTheme(transport, theme).catch((error: unknown) => {
      onError?.('Failed to update Element Call theme', error)
    })
  }

  const dispatchPreloadJoin = () => {
    if (stopped || preferredAudioDeviceLabel === null) return
    void joinElementCallWithMic(transport, preferredAudioDeviceLabel).catch((error: unknown) => {
      onError?.('Failed to join Element Call with selected microphone', error)
    })
  }

  api.once('ready', () => {
    if (stopped) return
    widgetReady = true
    if (pendingTheme !== null) {
      const themeToApply = pendingTheme
      pendingTheme = null
      dispatchTheme(themeToApply)
    }
    dispatchPreloadJoin()
  })

  return {
    setTheme(theme) {
      if (stopped) return
      if (!widgetReady) {
        pendingTheme = theme
        return
      }
      dispatchTheme(theme)
    },
    dispose() {
      stopped = true
      pendingTheme = null
    },
  }
}

/**
 * Hosts Element Call in `iframe` as a widget (the way Element Web embeds it): a Matrix client
 * logged in with the student's session credentials carries out the widget's requests, and the
 * room's events flow back into it. The heavy Matrix SDK is loaded here, on demand.
 *
 * The client keeps its encryption keys only in memory, so the device of the credentials is good for
 * a single start: a second one would have other keys.
 *
 * `signal` cancels a start still in progress, which then leaves nothing running. It acts before the
 * widget API is attached: an attached `ClientWidgetApi` keeps listening to the iframe after `stop()`
 * (it would then report a missing `contentLoaded` for every reload of the iframe).
 *
 * @returns handle to stop the host and update Element Call's live Compound theme.
 */
export async function startElementCallHost(
  iframe: HTMLIFrameElement,
  credentials: StudentCallCredentials,
  handlers: ElementCallHostHandlers,
  signal: AbortSignal,
  { theme, preferredAudioDeviceLabel }: ElementCallHostOptions = {}
): Promise<ElementCallHostHandle> {
  const noop = () => undefined
  const noopHandle: ElementCallHostHandle = { stop: noop, setTheme: noop }
  const normalizedAudioLabel = normalizePreferredAudioDeviceLabel(preferredAudioDeviceLabel)

  const [
    { ClientEvent, createClient, MatrixEventEvent, MemoryCryptoStore, RoomStateEvent },
    { ClientWidgetApi, Widget },
    driver,
  ] = await Promise.all([
    import('matrix-js-sdk'),
    import('matrix-widget-api'),
    import('./widget-driver'),
  ])
  if (signal.aborted) return noopHandle

  const client = createClient({
    baseUrl: credentials.homeserverUrl,
    accessToken: credentials.accessToken,
    userId: credentials.userId,
    deviceId: credentials.deviceId,
    // The default store is IndexedDB, which sometimes fails to open and has nothing to migrate.
    cryptoStore: new MemoryCryptoStore(),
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
    await client.initRustCrypto({ useIndexedDB: false })
    // Never stopped while startClient() is pending: it would go on to sync all the same.
    if (!signal.aborted) await client.startClient({ initialSyncLimit: 20 })
    await Promise.race([prepared, aborted])
  } catch (error) {
    stopClient()
    if (signal.aborted) return noopHandle
    throw error
  }
  if (signal.aborted) {
    stopClient()
    return noopHandle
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
    theme,
    preload: normalizedAudioLabel !== null,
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

  const bridgeController = createWidgetBridgeController(
    api,
    normalizedAudioLabel,
    (context, error) => {
      logger.warn(context, { error: String(error) })
    }
  )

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
    if (event.isEncrypted()) void client.decryptEventIfNeeded(event)
    else feedEvent(event)
  })
  client.on(RoomStateEvent.Events, (event) => {
    if (inRoom(event.getRoomId())) {
      void api.feedStateUpdate(event.getEffectiveEvent() as IRoomEvent).catch(() => undefined)
    }
  })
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

  // The LiveKit SDK in Element Call disconnects on `beforeunload`, so the server publishes the
  // student's leave while the page is still waiting for the next document. If that leave reached
  // Element Call, it would join again, and nobody would take that membership back.
  const stopSync = () => client.stopClient()
  window.addEventListener('beforeunload', stopSync)

  iframe.src = url
  return {
    stop() {
      bridgeController.dispose()
      window.removeEventListener('beforeunload', stopSync)
      api.stop()
      api.removeAllListeners()
      stopClient()
    },
    setTheme(nextTheme) {
      bridgeController.setTheme(nextTheme)
    },
  }
}
