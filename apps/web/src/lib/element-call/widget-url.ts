import { buildEtapa7WidgetFlags, type ElementCallTheme } from './call-bridge'

export interface ElementCallWidgetUrlInput {
  elementCallUrl: string
  widgetId: string
  /** The hosting page; Element Call posts its widget API messages to this origin. */
  parentUrl: string
  roomId: string
  userId: string
  deviceId: string
  homeserverUrl: string
  /** Synchronized Compound theme (`light` or `dark`); defaults to `'dark'`. */
  theme?: ElementCallTheme
  /** Pause Element Call before joining until the host sends `io.element.join` with mic selection. */
  preload?: boolean
}

/**
 * URL of Element Call (full package) in widget mode for one student and call. Everything goes in
 * the fragment, which browsers never send to a server. It has no `password`: Element Call would then
 * share that key among everyone instead of giving each participant their own.
 * The call starts audio-only, confined to the session's room, skipping Element Call's own lobby
 * with a solid Compound background and MoniBot's active theme.
 */
export function elementCallWidgetUrl(input: ElementCallWidgetUrlInput): string {
  const etapa7Flags = buildEtapa7WidgetFlags({
    theme: input.theme ?? 'dark',
    usePreload: input.preload ?? false,
  })
  const params = new URLSearchParams({
    widgetId: input.widgetId,
    parentUrl: input.parentUrl,
    roomId: input.roomId,
    userId: input.userId,
    deviceId: input.deviceId,
    baseUrl: input.homeserverUrl,
    intent: 'join_existing_voice',
    confineToRoom: 'true',
    header: 'none',
    lang: 'pt-BR',
    ...etapa7Flags,
  })
  const room = new URL(
    'room',
    input.elementCallUrl.endsWith('/') ? input.elementCallUrl : `${input.elementCallUrl}/`
  )
  return `${room.href}#?${params}`
}
