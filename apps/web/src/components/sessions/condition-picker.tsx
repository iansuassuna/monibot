'use client'

import type { ExperimentalCondition } from '@monibot/types'
import { getConditionMeta } from '@/components/domain/condition-badge'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cn } from '@/lib/utils'

/** In reading order of the grid: avatar and audio side by side, with RAG above. */
const CONDITIONS = [
  { ragEnabled: true, avatarEnabled: true },
  { ragEnabled: true, avatarEnabled: false },
  { ragEnabled: false, avatarEnabled: true },
  { ragEnabled: false, avatarEnabled: false },
].map((flags) => ({ flags, ...getConditionMeta(flags.ragEnabled, flags.avatarEnabled) }))

interface ConditionPickerProps {
  value: ExperimentalCondition | undefined
  onChange: (value: ExperimentalCondition) => void
  disabled?: boolean
  labelledBy: string
  describedBy: string
  invalid: boolean
}

/** The four cells of the study. One surface slides to the chosen one; the options never move. */
export function ConditionPicker({
  value,
  onChange,
  disabled,
  labelledBy,
  describedBy,
  invalid,
}: ConditionPickerProps) {
  const selectedKey = value && getConditionMeta(value.ragEnabled, value.avatarEnabled).key
  const selected = CONDITIONS.findIndex(({ key }) => key === selectedKey)
  return (
    <RadioGroup
      value={selectedKey ?? ''}
      onValueChange={(next) => {
        const condition = CONDITIONS.find(({ key }) => key === next)
        if (condition) onChange(condition.flags)
      }}
      disabled={disabled}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      aria-invalid={invalid}
      className="relative isolate grid-cols-2 gap-2 [grid-auto-rows:1fr]"
    >
      {CONDITIONS.map(({ key, label, swatchClassName }) => (
        // biome-ignore lint/a11y/noLabelWithoutControl: the radio is the button inside.
        <label
          key={key}
          className={cn(
            'flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 font-medium text-[13px] leading-[18px] sm:min-h-10 has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
            invalid && 'border-destructive',
            !disabled && 'cursor-pointer',
            key === selectedKey
              ? 'border-transparent text-accent-foreground'
              : !disabled && 'hover:bg-muted/50'
          )}
        >
          <span
            aria-hidden="true"
            className={cn('relative z-10 size-2 shrink-0 rounded-full', swatchClassName)}
          />
          <span className="relative z-10 flex-1">{label}</span>
          <RadioGroupItem
            value={key}
            className="relative z-10 border-muted-foreground/60 focus-visible:ring-0 data-checked:bg-transparent dark:data-checked:bg-transparent [&_[data-slot=radio-group-indicator]>span]:bg-primary"
          />
        </label>
      ))}
      {selected >= 0 && (
        <span
          aria-hidden="true"
          className="condition-surface pointer-events-none absolute top-0 left-0 h-[calc(50%-var(--spacing))] w-[calc(50%-var(--spacing))] rounded-lg border border-primary bg-accent/60"
          style={{
            translate: `calc(${selected % 2} * (100% + var(--spacing) * 2)) calc(${Math.floor(selected / 2)} * (100% + var(--spacing) * 2))`,
          }}
        />
      )}
    </RadioGroup>
  )
}
