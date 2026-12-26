import { describe, expect, test } from 'bun:test'
import { elementCallWidgetUrl } from './widget-url'

const base = {
  elementCallUrl: 'http://127.0.0.1:8090',
  widgetId: 'monibot-call-DEVICE',
  parentUrl: 'http://localhost:3000/room/abc',
  roomId: '!room:localhost',
  userId: '@aluno-0123456789abcdef0123:localhost',
  deviceId: 'DEVICE',
  homeserverUrl: 'http://127.0.0.1:8008',
}

const params = (url: string) => {
  const hash = new URL(url).hash
  return new URLSearchParams(hash.slice(hash.indexOf('?')))
}

describe('elementCallWidgetUrl', () => {
  test('opens the full package in widget mode at /room', () => {
    const url = new URL(elementCallWidgetUrl(base))
    expect(url.origin + url.pathname).toBe('http://127.0.0.1:8090/room')
    expect(params(url.href).get('widgetId')).toBe('monibot-call-DEVICE')
  })

  test('keeps every parameter in the fragment (never sent to a server)', () => {
    expect(new URL(elementCallWidgetUrl(base)).search).toBe('')
    expect(new URL(elementCallWidgetUrl({ ...base, theme: 'light', preload: true })).search).toBe(
      ''
    )
  })

  test('has no password, or Element Call would take the call for a shared-key one', () => {
    expect(params(elementCallWidgetUrl(base)).has('password')).toBe(false)
  })

  test('accepts a base URL with or without a trailing slash', () => {
    expect(elementCallWidgetUrl({ ...base, elementCallUrl: 'http://127.0.0.1:8090/' })).toBe(
      elementCallWidgetUrl(base)
    )
  })

  test('starts audio-only, confined to the session room, without Element Call chrome', () => {
    const p = params(elementCallWidgetUrl(base))
    expect(p.get('intent')).toBe('join_existing_voice')
    expect(p.get('confineToRoom')).toBe('true')
    expect(p.get('header')).toBe('none')
    expect(p.get('lang')).toBe('pt-BR')
  })

  test('applies Etapa 7 single-lobby, solid background, controls, and default dark theme flags', () => {
    const p = params(elementCallWidgetUrl(base))
    expect(p.get('theme')).toBe('dark')
    expect(p.get('background')).toBe('solid')
    expect(p.get('skipLobby')).toBe('true')
    expect(p.get('returnToLobby')).toBe('false')
    expect(p.get('showControls')).toBe('true')
    expect(p.has('preload')).toBe(false)
  })

  test('forwards explicit light theme and preload=true when requested', () => {
    const p = params(elementCallWidgetUrl({ ...base, theme: 'light', preload: true }))
    expect(p.get('theme')).toBe('light')
    expect(p.get('background')).toBe('solid')
    expect(p.get('skipLobby')).toBe('true')
    expect(p.get('returnToLobby')).toBe('false')
    expect(p.get('showControls')).toBe('true')
    expect(p.get('preload')).toBe('true')
  })

  test('tells Element Call who and where it is, for the widget API handshake', () => {
    const p = params(elementCallWidgetUrl(base))
    expect(p.get('parentUrl')).toBe('http://localhost:3000/room/abc')
    expect(p.get('roomId')).toBe('!room:localhost')
    expect(p.get('userId')).toBe('@aluno-0123456789abcdef0123:localhost')
    expect(p.get('deviceId')).toBe('DEVICE')
    expect(p.get('baseUrl')).toBe('http://127.0.0.1:8008')
  })
})
