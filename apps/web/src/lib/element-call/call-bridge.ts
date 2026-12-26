export type ElementCallTheme = 'light' | 'dark'

export interface Etapa7WidgetFlagsInput {
  theme: ElementCallTheme
  usePreload: boolean
}

export interface Etapa7WidgetFlags {
  theme: ElementCallTheme
  background: 'solid'
  skipLobby: 'true'
  returnToLobby: 'false'
  showControls: 'true'
  preload?: 'true'
}

/**
 * Minimal structural contract matching `ClientWidgetApi['transport']` (`ITransport` from
 * `matrix-widget-api`) so callers can pass `api.transport` directly without loading the
 * widget SDK at module evaluation time.
 */
export interface ElementCallTransportLike {
  send: (action: string, data: Record<string, unknown>) => Promise<unknown>
}

/** Matches `WidgetApiToWidgetAction.ThemeChange` (`'theme_change'`) in `matrix-widget-api`. */
export const ELEMENT_CALL_CLIENT_THEME_ACTION = 'theme_change'
export const ELEMENT_CALL_JOIN_ACTION = 'io.element.join'
export const ELEMENT_CALL_DEVICE_MUTE_ACTION = 'io.element.device_mute'

/**
 * Builds the Etapa 7 fragment parameters for Element Call (`v0.30.2`, Full Package in widget
 * mode): synchronized light/dark theme with solid Compound background (`background=solid`),
 * single pre-call lobby (`skipLobby=true`, `returnToLobby=false`), native bottom toolbar
 * (`showControls=true`), and optional `preload=true` when joining via `io.element.join`.
 */
export function buildEtapa7WidgetFlags({
  theme,
  usePreload,
}: Etapa7WidgetFlagsInput): Etapa7WidgetFlags {
  return {
    theme,
    background: 'solid',
    skipLobby: 'true',
    returnToLobby: 'false',
    showControls: 'true',
    ...(usePreload ? { preload: 'true' } : {}),
  }
}

/**
 * Switches Element Call's active Compound theme (`.cpd-theme-light` / `.cpd-theme-dark`) live
 * over the Matrix widget transport without reloading the iframe or interrupting WebRTC media.
 */
export async function sendElementCallTheme(
  transport: ElementCallTransportLike,
  theme: ElementCallTheme
): Promise<void> {
  await transport.send(ELEMENT_CALL_CLIENT_THEME_ACTION, { name: theme })
}

/**
 * Completes Element Call's `preload=true` handshake (`io.element.join`) with audio-only media
 * (`videoInput: null`).
 *
 * In Element Call `v0.30.2` (`src/room/CallView.tsx:658-667`), a non-null `audioInput` is
 * matched by `MediaDeviceInfo.label` (`findDeviceByName`); if the iframe origin has not yet
 * exposed labels on first enumeration, `findDeviceByName` returns `undefined` and silently
 * mutes the student (`audio.setEnabled$(false)`). Sending `io.element.device_mute` with
 * `{ audio_enabled: true }` right after an explicit device join ensures fallback to the
 * default microphone remains unmuted.
 */
export async function joinElementCallWithMic(
  transport: ElementCallTransportLike,
  preferredAudioDeviceLabel: string | null
): Promise<void> {
  const normalizedLabel =
    preferredAudioDeviceLabel !== null && preferredAudioDeviceLabel.trim().length > 0
      ? preferredAudioDeviceLabel.trim()
      : null

  await transport.send(ELEMENT_CALL_JOIN_ACTION, {
    audioInput: normalizedLabel,
    videoInput: null,
  })

  if (normalizedLabel !== null) {
    await transport.send(ELEMENT_CALL_DEVICE_MUTE_ACTION, {
      audio_enabled: true,
    })
  }
}
