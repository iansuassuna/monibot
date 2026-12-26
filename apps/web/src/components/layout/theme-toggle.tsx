'use client'

import { type LucideIcon, Monitor, Moon, Sun } from 'lucide-react'
import { cn } from '@/lib/utils'
import { type ThemePreference, useThemeStore } from '@/stores/theme-store'

export const THEME_OPTIONS: ReadonlyArray<{
  value: ThemePreference
  label: string
  icon: LucideIcon
}> = [
  { value: 'system', label: 'Sistema', icon: Monitor },
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Escuro', icon: Moon },
]

export interface ThemeToggleProps {
  className?: string
}

/** Compact 3-way segmented theme pill (`Sistema` / `Claro` / `Escuro`), icon-only on phones. */
export function ThemeToggle({ className }: ThemeToggleProps) {
  const preference = useThemeStore((s) => s.preference)
  const hydrated = useThemeStore((s) => s.hydrated)
  const setPreference = useThemeStore((s) => s.setPreference)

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
        const Icon = option.icon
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
            <Icon aria-hidden="true" className="size-4 sm:hidden" />
            <span className="sr-only sm:not-sr-only">{option.label}</span>
          </button>
        )
      })}
    </fieldset>
  )
}
