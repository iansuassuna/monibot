import { afterEach, describe, expect, test } from 'bun:test'
import { WidgetApiToWidgetAction } from 'matrix-widget-api'
import { ELEMENT_CALL_DEVICE_MUTE_ACTION, ELEMENT_CALL_JOIN_ACTION } from './call-bridge'
import {
  createWidgetBridgeController,
  normalizePreferredAudioDeviceLabel,
  type ReadyBridgeApiLike,
  startElementCallHost,
} from './widget-host'

let server: ReturnType<typeof Bun.serve> | undefined

afterEach(async () => {
  await server?.stop(true)
  server = undefined
})

/** Stops a host while it waits for its first sync; returns what is left of it. */
async function stopWhileSyncing() {
  const controller = new AbortController()
  const requests: string[] = []
  let syncing = 0
  server = Bun.serve({
    port: 0,
    async fetch(request) {
      const { pathname } = new URL(request.url)
      requests.push(pathname)
      if (pathname.endsWith('/versions')) return Response.json({ versions: ['v1.11'] })
      if (pathname.includes('/pushrules/')) return Response.json({ global: {} })
      if (pathname.endsWith('/filter')) return Response.json({ filter_id: '1' })
      if (!pathname.endsWith('/sync')) return Response.json({}, { status: 404 })
      syncing++
      controller.abort()
      // Never answered, like a homeserver that is down: only the client can give up.
      await new Promise((resolve) => request.signal.addEventListener('abort', resolve))
      syncing--
      return Response.json({})
    },
  })
  const iframe = { src: '' }
  const handle = await startElementCallHost(
    iframe as HTMLIFrameElement,
    {
      homeserverUrl: server.url.origin,
      elementCallUrl: 'http://element-call.test',
      userId: '@aluno:localhost',
      deviceId: 'ALUNO',
      accessToken: 'token-de-teste',
      roomId: '!sessao:localhost',
    },
    { onHangup: () => undefined },
    controller.signal,
    { theme: 'light', preferredAudioDeviceLabel: 'Headset USB' }
  )
  handle.setTheme('dark')
  handle.stop()
  await Bun.sleep(100)
  const atStop = requests.length
  await Bun.sleep(300)
  return { iframe, syncing, later: requests.slice(atStop) }
}

function createFakeBridgeApi() {
  const sent: Array<{ action: string; data: Record<string, unknown> }> = []
  const listeners: Array<() => void> = []

  const api: ReadyBridgeApiLike = {
    transport: {
      async send(action, data) {
        sent.push({ action: String(action), data })
        return {}
      },
    },
    once(_event, listener) {
      listeners.push(listener)
    },
  }

  return {
    api,
    sent,
    markReady() {
      for (const listener of listeners.splice(0)) {
        listener()
      }
    },
  }
}

describe('startElementCallHost stopped while starting', () => {
  test('leaves nothing running', async () => {
    const { iframe, syncing, later } = await stopWhileSyncing()
    expect({ src: iframe.src, syncing, later }).toEqual({ src: '', syncing: 0, later: [] })
  })
})

describe('normalizePreferredAudioDeviceLabel', () => {
  test('returns null for nullish or blank labels and trims explicit device labels', () => {
    expect(normalizePreferredAudioDeviceLabel(undefined)).toBeNull()
    expect(normalizePreferredAudioDeviceLabel(null)).toBeNull()
    expect(normalizePreferredAudioDeviceLabel('   ')).toBeNull()
    expect(normalizePreferredAudioDeviceLabel('  USB Mic Pro  ')).toBe('USB Mic Pro')
  })
})

describe('createWidgetBridgeController', () => {
  test('waits for ClientWidgetApi ready before flushing queued ThemeChange and explicit mic join', async () => {
    const fake = createFakeBridgeApi()
    const controller = createWidgetBridgeController(fake.api, 'USB Mic Pro')

    controller.setTheme('light')
    controller.setTheme('dark')
    expect(fake.sent).toEqual([])

    fake.markReady()
    await Bun.sleep(0)

    expect(fake.sent).toEqual([
      { action: WidgetApiToWidgetAction.ThemeChange, data: { name: 'dark' } },
      { action: ELEMENT_CALL_JOIN_ACTION, data: { audioInput: 'USB Mic Pro', videoInput: null } },
      { action: ELEMENT_CALL_DEVICE_MUTE_ACTION, data: { audio_enabled: true } },
    ])

    controller.setTheme('light')
    await Bun.sleep(0)
    expect(fake.sent.at(-1)).toEqual({
      action: WidgetApiToWidgetAction.ThemeChange,
      data: { name: 'light' },
    })
  })

  test('does not send io.element.join when using system default mic (null) and stops sending after dispose', async () => {
    const fake = createFakeBridgeApi()
    const controller = createWidgetBridgeController(fake.api, null)
    fake.markReady()
    await Bun.sleep(0)
    expect(fake.sent).toEqual([])

    controller.setTheme('light')
    await Bun.sleep(0)
    expect(fake.sent).toEqual([
      { action: WidgetApiToWidgetAction.ThemeChange, data: { name: 'light' } },
    ])

    controller.dispose()
    controller.setTheme('dark')
    await Bun.sleep(0)
    expect(fake.sent).toHaveLength(1)
  })
})
