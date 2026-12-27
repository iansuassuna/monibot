'use client'

import { type ReactNode, useState } from 'react'
import { cn } from '@/lib/utils'

/**
 * A value that shows when it changes: only it moves, 2 px, while its label and its neighbours stay.
 * `value` is what counts as a change, so a refetch with the same data moves nothing, and neither
 * does the first render.
 */
export function ChangingValue({
  value,
  children = value,
  className,
}: {
  value: string
  children?: ReactNode
  className?: string
}) {
  const [shown, setShown] = useState({ value, changes: 0 })
  if (shown.value !== value) setShown({ value, changes: shown.changes + 1 })
  return (
    <span
      key={shown.changes}
      data-slot="changing-value"
      className={cn('block', shown.changes > 0 && 'value-change', className)}
    >
      {children}
    </span>
  )
}
