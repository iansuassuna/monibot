import type { ReactNode } from 'react'
import type { ModelFact } from '@/lib/model-options'
import { cn } from '@/lib/utils'

const FACT_TONES: Record<ModelFact['tone'], string> = {
  normal: 'font-medium',
  warning: 'font-medium text-warning-ink',
  unknown: 'text-muted-foreground',
}

export function Fact({ label, value, tone }: ModelFact) {
  return (
    <div className="contents">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn('wrap-anywhere text-right', FACT_TONES[tone])}>{value}</dd>
    </div>
  )
}

interface ChoiceDetailsProps {
  id: string
  /** Undefined when all there is is the id. */
  name: string | undefined
  description?: string | null
  facts: readonly ModelFact[]
  /** Facts that are asked for only now. */
  children?: ReactNode
  /** In place of the facts, when there are none. */
  note: string
}

/** What is known of a model or a voice, on the right side of the list. */
export function ChoiceDetails({
  id,
  name,
  description,
  facts,
  children,
  note,
}: ChoiceDetailsProps) {
  return (
    <>
      <h3 className="wrap-anywhere font-semibold text-[15px] leading-5 tracking-tight">
        {name ?? id}
      </h3>
      {name && name !== id && (
        <p className="wrap-anywhere mt-0.5 text-muted-foreground text-xs">{id}</p>
      )}
      {facts.length > 0 ? (
        <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2 text-[13px] leading-[18px]">
          {facts.map((known) => (
            <Fact key={known.label} {...known} />
          ))}
          {children}
        </dl>
      ) : (
        <p className="mt-3 text-muted-foreground text-xs leading-4">{note}</p>
      )}
      {description && (
        <p className="wrap-anywhere mt-3 text-muted-foreground text-xs leading-4">{description}</p>
      )}
    </>
  )
}
