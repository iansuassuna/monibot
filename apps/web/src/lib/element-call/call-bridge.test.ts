import { describe, expect, test } from 'bun:test'
import { WidgetApiToWidgetAction } from 'matrix-widget-api'
import {
  buildEtapa7WidgetFlags,
  ELEMENT_CALL_CLIENT_THEME_ACTION,
  ELEMENT_CALL_DEVICE_MUTE_ACTION,
  ELEMENT_CALL_JOIN_ACTION,
  type ElementCallTransportLike,
  joinElementCallWithMic,
  sendElementCallTheme,
} from './call-bridge'

interface SentAction {
  action: string
  data: Record<string, unknown>
}

function createRecordingTransport(): {
  transport: ElementCallTransportLike
  sent: SentAction[]
} {
  const sent: SentAction[] = []
  return {
    sent,
    transport: {
      send: async (action, data) => {
        sent.push({ action, data })
        return {}
      },
    },
  }
}

describe('buildEtapa7WidgetFlags', () => {
  test('enforces solid background, single lobby skip, and native controls without preload when using default mic', () => {
    const flags = buildEtapa7WidgetFlags({ theme: 'dark', usePreload: false })

    expect(flags).toEqual({
      theme: 'dark',
      background: 'solid',
      skipLobby: 'true',
      returnToLobby: 'false',
      showControls: 'true',
    })
    expect('preload' in flags).toBe(false)

    // Spreads cleanly into URLSearchParams for widget-url.ts in Stage 7B
    const search = new URLSearchParams({ widgetId: 'w-1', ...flags })
    expect(search.get('theme')).toBe('dark')
    expect(search.get('background')).toBe('solid')
    expect(search.get('skipLobby')).toBe('true')
    expect(search.get('returnToLobby')).toBe('false')
    expect(search.get('showControls')).toBe('true')
    expect(search.get('preload')).toBeNull()
  })

  test('includes preload=true when host-driven microphone selection handshake is enabled', () => {
    const flags = buildEtapa7WidgetFlags({ theme: 'light', usePreload: true })

    expect(flags).toEqual({
      theme: 'light',
      background: 'solid',
      skipLobby: 'true',
      returnToLobby: 'false',
      showControls: 'true',
      preload: 'true',
    })
  })
})

describe('sendElementCallTheme', () => {
  test('sends WidgetApiToWidgetAction.ThemeChange ("theme_change") with { name: theme } for live Compound theme sync', async () => {
    const { transport, sent } = createRecordingTransport()

    expect(ELEMENT_CALL_CLIENT_THEME_ACTION).toBe(WidgetApiToWidgetAction.ThemeChange)

    await sendElementCallTheme(transport, 'dark')
    await sendElementCallTheme(transport, 'light')

    expect(sent).toEqual([
      { action: WidgetApiToWidgetAction.ThemeChange, data: { name: 'dark' } },
      { action: WidgetApiToWidgetAction.ThemeChange, data: { name: 'light' } },
    ])
  })
})

describe('joinElementCallWithMic', () => {
  test('joins audio-only with audioInput: null and skips extra device_mute when keeping system default mic', async () => {
    const { transport, sent } = createRecordingTransport()

    await joinElementCallWithMic(transport, null)

    expect(sent).toEqual([
      {
        action: ELEMENT_CALL_JOIN_ACTION,
        data: { audioInput: null, videoInput: null },
      },
    ])
  })

  test('joins with trimmed device label and immediately confirms audio_enabled: true to prevent CallView silent mute', async () => {
    const { transport, sent } = createRecordingTransport()

    await joinElementCallWithMic(transport, '  Headset USB Logitech H390  ')

    expect(sent).toEqual([
      {
        action: ELEMENT_CALL_JOIN_ACTION,
        data: { audioInput: 'Headset USB Logitech H390', videoInput: null },
      },
      {
        action: ELEMENT_CALL_DEVICE_MUTE_ACTION,
        data: { audio_enabled: true },
      },
    ])
  })

  test('treats blank whitespace-only label as null default microphone so Element Call never mutes on empty name', async () => {
    const { transport, sent } = createRecordingTransport()

    await joinElementCallWithMic(transport, '   ')

    expect(sent).toEqual([
      {
        action: ELEMENT_CALL_JOIN_ACTION,
        data: { audioInput: null, videoInput: null },
      },
    ])
  })
})
