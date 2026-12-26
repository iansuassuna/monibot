import { cn } from '@/lib/utils'
import type { ConditionSeries } from './conditions'

interface ConditionNameProps {
  series: ConditionSeries
  className?: string
}

/** Swatch and name of a condition: the color never carries the identity alone. */
export function ConditionName({ series, className }: ConditionNameProps) {
  return (
    <span className={cn('inline-flex items-center gap-2 whitespace-nowrap', className)}>
      <span
        className={cn('size-2 shrink-0 rounded-full', series.swatchClassName)}
        aria-hidden="true"
      />
      {series.label}
    </span>
  )
}
