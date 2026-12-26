import { describe, expect, test } from 'bun:test'
import {
  applyThemeToDom,
  createThemeSyncController,
  parseStoredThemePreference,
  persistThemePreference,
  resolveThemePreference,
  THEME_STORAGE_KEY,
  type ThemeDomAdapter,
  type ThemePreference,
  type ThemeStorageAdapter,
} from './theme-store'

function createMockStorage(
  initial?: Record<string, string>,
  throwOnAccess = false
): ThemeStorageAdapter & {
  data: Map<string, string>
} {
  const data = new Map<string, string>(Object.entries(initial ?? {}))
  return {
    data,
    getItem(key: string) {
      if (throwOnAccess) throw new Error('SecurityError: storage blocked')
      return data.get(key) ?? null
    },
    setItem(key: string, value: string) {
      if (throwOnAccess) throw new Error('QuotaExceededError: storage blocked')
      data.set(key, value)
    },
    removeItem(key: string) {
      if (throwOnAccess) throw new Error('SecurityError: storage blocked')
      data.delete(key)
    },
  }
}

function createMockDom() {
  const classes = new Set<string>()
  let metaContent = 'light dark'
  let mediaListener: ((matches: boolean) => void) | null = null
  let storageListener: ((key: string | null, newValue: string | null) => void) | null = null
  let prefersDark = false

  const adapter: ThemeDomAdapter = {
    getSystemPrefersDark: () => prefersDark,
    setRootClasses(next) {
      classes.delete('light')
      classes.delete('dark')
      if (next === 'light' || next === 'dark') {
        classes.add(next)
      }
    },
    setMetaColorScheme(content) {
      metaContent = content
    },
    onSystemPrefersDarkChange(listener) {
      mediaListener = listener
      return () => {
        if (mediaListener === listener) mediaListener = null
      }
    },
    onStorageChange(listener) {
      storageListener = listener
      return () => {
        if (storageListener === listener) storageListener = null
      }
    },
  }

  return {
    adapter,
    classes,
    getMetaContent: () => metaContent,
    emitMediaChange(nextPrefersDark: boolean) {
      prefersDark = nextPrefersDark
      mediaListener?.(nextPrefersDark)
    },
    emitStorageChange(key: string | null, newValue: string | null) {
      storageListener?.(key, newValue)
    },
    hasActiveListeners: () => mediaListener !== null || storageListener !== null,
  }
}

describe('theme-store pure resolution & persistence', () => {
  test('parses valid stored preferences and falls back to system on corrupted or missing values', () => {
    expect(parseStoredThemePreference('light')).toBe('light')
    expect(parseStoredThemePreference('dark')).toBe('dark')
    expect(parseStoredThemePreference('system')).toBe('system')
    expect(parseStoredThemePreference(null)).toBe('system')
    expect(parseStoredThemePreference('')).toBe('system')
    expect(parseStoredThemePreference('sepia')).toBe('system')
  })

  test('resolves explicit preference directly and delegates system preference to matchMedia boolean', () => {
    expect(resolveThemePreference('light', true)).toBe('light')
    expect(resolveThemePreference('dark', false)).toBe('dark')
    expect(resolveThemePreference('system', false)).toBe('light')
    expect(resolveThemePreference('system', true)).toBe('dark')
  })

  test('removes monibot-theme storage key when preference is system and writes explicit light/dark', () => {
    const storage = createMockStorage({ [THEME_STORAGE_KEY]: 'dark' })
    persistThemePreference(storage, 'system')
    expect(storage.data.has(THEME_STORAGE_KEY)).toBe(false)

    persistThemePreference(storage, 'light')
    expect(storage.data.get(THEME_STORAGE_KEY)).toBe('light')

    persistThemePreference(storage, 'dark')
    expect(storage.data.get(THEME_STORAGE_KEY)).toBe('dark')
  })

  test('survives blocked localStorage without throwing', () => {
    const blocked = createMockStorage({}, true)
    expect(() => persistThemePreference(blocked, 'dark')).not.toThrow()
    expect(() => persistThemePreference(blocked, 'system')).not.toThrow()
  })

  test('applies mutually exclusive root classes and matching color-scheme meta content', () => {
    const dom = createMockDom()

    applyThemeToDom(dom.adapter, 'dark', 'dark')
    expect(dom.classes.has('dark')).toBe(true)
    expect(dom.classes.has('light')).toBe(false)
    expect(dom.getMetaContent()).toBe('dark')

    applyThemeToDom(dom.adapter, 'light', 'light')
    expect(dom.classes.has('light')).toBe(true)
    expect(dom.classes.has('dark')).toBe(false)
    expect(dom.getMetaContent()).toBe('light')

    applyThemeToDom(dom.adapter, 'system', 'dark')
    expect(dom.classes.has('dark')).toBe(true)
    expect(dom.classes.has('light')).toBe(false)
    expect(dom.getMetaContent()).toBe('light dark')

    applyThemeToDom(dom.adapter, 'system', 'light')
    expect(dom.classes.has('dark')).toBe(false)
    expect(dom.classes.has('light')).toBe(false)
    expect(dom.getMetaContent()).toBe('light dark')
  })

  test('sync controller reacts to OS matchMedia changes in system mode and cross-tab storage events', () => {
    const storage = createMockStorage({ [THEME_STORAGE_KEY]: 'light' })
    const dom = createMockDom()
    const snapshots: Array<{ preference: ThemePreference; resolvedTheme: 'light' | 'dark' }> = []

    const controller = createThemeSyncController({
      storage,
      dom: dom.adapter,
      onChange: (preference, resolvedTheme) => {
        snapshots.push({ preference, resolvedTheme })
      },
    })

    // Initial hydration reads stored 'light'
    expect(snapshots.at(-1)).toEqual({ preference: 'light', resolvedTheme: 'light' })
    expect(dom.classes.has('light')).toBe(true)

    // OS switches to dark while explicit 'light' is active -> resolvedTheme stays 'light'
    dom.emitMediaChange(true)
    expect(snapshots.at(-1)).toEqual({ preference: 'light', resolvedTheme: 'light' })

    // User selects 'system' while OS is dark -> key removed, resolvedTheme becomes 'dark'
    controller.setPreference('system')
    expect(storage.data.has(THEME_STORAGE_KEY)).toBe(false)
    expect(snapshots.at(-1)).toEqual({ preference: 'system', resolvedTheme: 'dark' })
    expect(dom.classes.has('dark')).toBe(true)
    expect(dom.getMetaContent()).toBe('light dark')

    // OS switches back to light while in 'system' -> resolvedTheme follows immediately
    dom.emitMediaChange(false)
    expect(snapshots.at(-1)).toEqual({ preference: 'system', resolvedTheme: 'light' })
    expect(dom.classes.has('dark')).toBe(false)

    // Another tab sets 'dark' via storage event -> updates preference and DOM
    dom.emitStorageChange(THEME_STORAGE_KEY, 'dark')
    expect(snapshots.at(-1)).toEqual({ preference: 'dark', resolvedTheme: 'dark' })
    expect(dom.classes.has('dark')).toBe(true)
    expect(dom.getMetaContent()).toBe('dark')

    // Unrelated storage key is ignored
    const countBefore = snapshots.length
    dom.emitStorageChange('other-key', 'light')
    expect(snapshots.length).toBe(countBefore)

    // Cleanup detaches both listeners
    controller.dispose()
    expect(dom.hasActiveListeners()).toBe(false)
  })
})
