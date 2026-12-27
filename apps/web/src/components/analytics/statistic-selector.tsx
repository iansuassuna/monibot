'use client'

import { useLayoutEffect, useRef } from 'react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { STATISTICS, type Statistic } from './analytics-summary'

/** Keep the Radix buttons stationary while the selection moves between unequal widths. */
export function StatisticSelector({
  statistic,
  onChange,
}: {
  statistic: Statistic
  onChange: (statistic: Statistic) => void
}) {
  const surface = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const pill = surface.current
    const group = pill?.parentElement
    const active = group?.querySelector<HTMLElement>(`[data-statistic="${statistic.key}"]`)
    if (!pill || !group || !active) return

    const align = () => {
      const target = active.getBoundingClientRect()
      const left = target.left - group.getBoundingClientRect().left - group.clientLeft
      pill.style.left = `${left}px`
      pill.style.width = `${target.width}px`
    }

    // Read the in-flight position before cancelling so a second click can reverse direction.
    const before = pill.getBoundingClientRect()
    for (const animation of pill.getAnimations()) animation.cancel()
    align()
    const after = pill.getBoundingClientRect()
    if (
      before.width &&
      after.width &&
      window.matchMedia('(prefers-reduced-motion: no-preference)').matches
    ) {
      pill.animate(
        [
          {
            transform: `translateX(${before.left - after.left}px) scaleX(${before.width / after.width})`,
          },
          { transform: 'none' },
        ],
        { duration: 180, easing: 'cubic-bezier(.22,1,.36,1)' }
      )
    }
    const observer = new ResizeObserver(align)
    for (const item of group.querySelectorAll('button')) observer.observe(item)
    return () => observer.disconnect()
  }, [statistic.key])

  return (
    <ToggleGroup
      type="single"
      value={statistic.key}
      onValueChange={(value) => {
        const next = STATISTICS.find(({ key }) => key === value)
        if (next) onChange(next)
      }}
      size="sm"
      spacing={1}
      className="relative isolate border border-border bg-muted p-0.5"
      aria-label="Estatística da latência"
    >
      <span
        ref={surface}
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0.5 left-0 w-0 origin-left transition-none rounded-md bg-card ring-1 ring-foreground/10"
      />
      {STATISTICS.map(({ key, label }) => (
        <ToggleGroupItem
          key={key}
          data-statistic={key}
          value={key}
          className="relative text-muted-foreground transition-colors hover:bg-transparent data-[state=on]:bg-transparent data-[state=on]:text-foreground"
        >
          {label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
