import { create } from 'zustand'
import { devtools } from 'zustand/middleware'

export type ThemePreference = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'monibot-theme'
const DARK_MEDIA_QUERY = '(prefers-color-scheme: dark)'

export interface ThemeStorageAdapter {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

export interface ThemeDomAdapter {
  getSystemPrefersDark: () => boolean
  setRootClasses: (activeClass: 'light' | 'dark' | null) => void
  setMetaColorScheme: (content: 'light dark' | 'light' | 'dark') => void
  onSystemPrefersDarkChange: (listener: (matches: boolean) => void) => () => void
  onStorageChange: (listener: (key: string | null, newValue: string | null) => void) => () => void
}

/** Parses a raw `localStorage` value into a valid `ThemePreference`, defaulting to `'system'`. */
export function parseStoredThemePreference(raw: string | null | undefined): ThemePreference {
  if (raw === 'light' || raw === 'dark' || raw === 'system') {
    return raw
  }
  return 'system'
}

/** Resolves the effective `'light' | 'dark'` theme from user preference and OS `prefers-color-scheme`. */
export function resolveThemePreference(
  preference: ThemePreference,
  systemPrefersDark: boolean
): ResolvedTheme {
  if (preference === 'light' || preference === 'dark') {
    return preference
  }
  return systemPrefersDark ? 'dark' : 'light'
}

/** Persists explicit `'light' | 'dark'` preferences and removes the storage key when `'system'`. */
export function persistThemePreference(
  storage: ThemeStorageAdapter | null,
  preference: ThemePreference
): void {
  if (!storage) return
  try {
    if (preference === 'system') {
      storage.removeItem(THEME_STORAGE_KEY)
    } else {
      storage.setItem(THEME_STORAGE_KEY, preference)
    }
  } catch {
    // Private browsing or sandboxed iframes may reject storage writes; in-memory state still works.
  }
}

function readStoredThemePreference(storage: ThemeStorageAdapter | null): ThemePreference {
  if (!storage) return 'system'
  try {
    return parseStoredThemePreference(storage.getItem(THEME_STORAGE_KEY))
  } catch {
    return 'system'
  }
}

/**
 * Syncs `<html>` classes (`.dark` / `.light`) and `<meta name="color-scheme">` with the active theme.
 *
 * Notice `.dark` is applied even in `'system'` mode when OS prefers dark so Tailwind's
 * `@custom-variant dark (&:is(.dark *))` utilities match CSS variable media-query parity.
 */
export function applyThemeToDom(
  dom: ThemeDomAdapter,
  preference: ThemePreference,
  resolvedTheme: ResolvedTheme
): void {
  const activeClass = preference === 'light' ? 'light' : resolvedTheme === 'dark' ? 'dark' : null
  dom.setRootClasses(activeClass)
  dom.setMetaColorScheme(preference === 'system' ? 'light dark' : preference)
}

export interface ThemeSyncController {
  setPreference: (preference: ThemePreference) => void
  dispose: () => void
}

/** Creates a testable controller keeping storage, `matchMedia`, cross-tab `storage`, and DOM in sync. */
export function createThemeSyncController(options: {
  storage: ThemeStorageAdapter | null
  dom: ThemeDomAdapter
  onChange: (preference: ThemePreference, resolvedTheme: ResolvedTheme) => void
}): ThemeSyncController {
  let currentPreference = readStoredThemePreference(options.storage)

  const sync = (nextPreference: ThemePreference) => {
    currentPreference = nextPreference
    const nextResolved = resolveThemePreference(nextPreference, options.dom.getSystemPrefersDark())
    applyThemeToDom(options.dom, nextPreference, nextResolved)
    options.onChange(nextPreference, nextResolved)
  }

  sync(currentPreference)

  const offMedia = options.dom.onSystemPrefersDarkChange((prefersDark) => {
    if (currentPreference !== 'system') return
    const nextResolved = resolveThemePreference('system', prefersDark)
    applyThemeToDom(options.dom, 'system', nextResolved)
    options.onChange('system', nextResolved)
  })

  const offStorage = options.dom.onStorageChange((key, newValue) => {
    if (key !== null && key !== THEME_STORAGE_KEY) return
    sync(parseStoredThemePreference(newValue))
  })

  return {
    setPreference(preference: ThemePreference) {
      persistThemePreference(options.storage, preference)
      sync(preference)
    },
    dispose() {
      offMedia()
      offStorage()
    },
  }
}

function createBrowserDomAdapter(): ThemeDomAdapter | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return null
  }
  const mediaQuery =
    typeof window.matchMedia === 'function' ? window.matchMedia(DARK_MEDIA_QUERY) : null

  return {
    getSystemPrefersDark: () => mediaQuery?.matches ?? false,
    setRootClasses(activeClass) {
      const root = document.documentElement
      root.classList.remove('light', 'dark')
      if (activeClass) {
        root.classList.add(activeClass)
      }
    },
    setMetaColorScheme(content) {
      const meta = document.querySelector('meta[name="color-scheme"]')
      if (meta) {
        meta.setAttribute('content', content)
      }
    },
    onSystemPrefersDarkChange(listener) {
      if (!mediaQuery) return () => {}
      const handler = (event: MediaQueryListEvent) => listener(event.matches)
      mediaQuery.addEventListener('change', handler)
      return () => mediaQuery.removeEventListener('change', handler)
    },
    onStorageChange(listener) {
      const handler = (event: StorageEvent) => listener(event.key, event.newValue)
      window.addEventListener('storage', handler)
      return () => window.removeEventListener('storage', handler)
    },
  }
}

function getBrowserStorage(): ThemeStorageAdapter | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export interface ThemeStore {
  preference: ThemePreference
  resolvedTheme: ResolvedTheme
  hydrated: boolean
  setPreference: (preference: ThemePreference) => void
  initThemeSync: () => () => void
}

let activeController: ThemeSyncController | null = null
let activeSubscribers = 0

/** Reactive 3-way theme store (`system` | `light` | `dark`) synced with DOM, OS, and cross-tab storage. */
export const useThemeStore = create<ThemeStore>()(
  devtools(
    (set) => ({
      preference: 'system',
      resolvedTheme: 'light',
      hydrated: false,
      setPreference: (preference) => {
        if (activeController) {
          activeController.setPreference(preference)
          return
        }
        const storage = getBrowserStorage()
        persistThemePreference(storage, preference)
        const dom = createBrowserDomAdapter()
        const resolvedTheme = resolveThemePreference(
          preference,
          dom?.getSystemPrefersDark() ?? false
        )
        if (dom) {
          applyThemeToDom(dom, preference, resolvedTheme)
        }
        set({ preference, resolvedTheme, hydrated: true })
      },
      initThemeSync: () => {
        const dom = createBrowserDomAdapter()
        if (!dom) return () => {}

        activeSubscribers += 1
        if (!activeController) {
          activeController = createThemeSyncController({
            storage: getBrowserStorage(),
            dom,
            onChange: (preference, resolvedTheme) => {
              set({ preference, resolvedTheme, hydrated: true })
            },
          })
        }

        let disposed = false
        return () => {
          if (disposed) return
          disposed = true
          activeSubscribers = Math.max(0, activeSubscribers - 1)
          if (activeSubscribers === 0 && activeController) {
            activeController.dispose()
            activeController = null
          }
        }
      },
    }),
    { name: 'theme-store' }
  )
)
