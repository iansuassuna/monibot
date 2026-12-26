'use client'

import { useEffect } from 'react'
import { cn } from '@/lib/utils'
import { type ThemePreference, useThemeStore } from '@/stores/theme-store'

const THEME_OPTIONS: ReadonlyArray<{ value: ThemePreference; label: string }> = [
  { value: 'system', label: 'Sistema' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
]

export interface ThemeToggleProps {
  className?: string
}

/** Compact 3-way segmented theme pill (`Sistema` / `Claro` / `Escuro`). */
export function ThemeToggle({ className }: ThemeToggleProps) {
  const preference = useThemeStore((s) => s.preference)
  const hydrated = useThemeStore((s) => s.hydrated)
  const setPreference = useThemeStore((s) => s.setPreference)
  const initThemeSync = useThemeStore((s) => s.initThemeSync)

  useEffect(() => {
    return initThemeSync()
  }, [initThemeSync])

  return (
    <fieldset
      aria-label="Tema da interface"
      data-slot="theme-toggle"
      className={cn(
        'm-0 inline-flex items-center rounded-full border border-border bg-muted p-0.5 font-medium text-xs',
        className
      )}
    >
      {THEME_OPTIONS.map((option) => {
        const active = hydrated && preference === option.value
        return (
          <button
            key={option.value}
            type="button"
            data-slot="button"
            aria-pressed={active}
            onClick={() => setPreference(option.value)}
            className={cn(
              'rounded-full px-2.5 py-1 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
              active
                ? 'bg-card text-foreground ring-1 ring-foreground/10'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {option.label}
          </button>
        )
      })}
    </fieldset>
  )
}
