import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export interface ConditionMeta {
  key: 'rag-avatar' | 'rag-audio' | 'llm-avatar' | 'llm-audio'
  label: string
  shortLabel: string
  swatchClassName: string
  colorVar: string
}

/**
 * Maps a `(ragEnabled, avatarEnabled)` cell of the 2x2 factorial design to its fixed
 * CVD-validated `--chart-1..4` swatch token and pt-BR label. Researcher UI only.
 */
export function getConditionMeta(ragEnabled: boolean, avatarEnabled: boolean): ConditionMeta {
  if (ragEnabled && avatarEnabled) {
    return {
      key: 'rag-avatar',
      label: 'RAG + Avatar',
      shortLabel: 'RAG+Av',
      swatchClassName: 'bg-chart-1',
      colorVar: 'var(--chart-1)',
    }
  }
  if (ragEnabled && !avatarEnabled) {
    return {
      key: 'rag-audio',
      label: 'RAG + Só áudio',
      shortLabel: 'RAG+Áud',
      swatchClassName: 'bg-chart-2',
      colorVar: 'var(--chart-2)',
    }
  }
  if (!ragEnabled && avatarEnabled) {
    return {
      key: 'llm-avatar',
      label: 'Sem RAG + Avatar',
      shortLabel: 'SR+Av',
      swatchClassName: 'bg-chart-3',
      colorVar: 'var(--chart-3)',
    }
  }
  return {
    key: 'llm-audio',
    label: 'Sem RAG + Só áudio',
    shortLabel: 'SR+Áud',
    swatchClassName: 'bg-chart-4',
    colorVar: 'var(--chart-4)',
  }
}

export interface ConditionBadgeProps {
  ragEnabled: boolean
  avatarEnabled: boolean
  compact?: boolean
  className?: string
}

/**
 * Researcher-only badge displaying one 2x2 experimental condition with its fixed 8px
 * CVD-validated `--chart-1..4` swatch dot and high-contrast `--foreground` text.
 * Never render on student-facing screens.
 */
export function ConditionBadge({
  ragEnabled,
  avatarEnabled,
  compact = false,
  className,
}: ConditionBadgeProps) {
  const meta = getConditionMeta(ragEnabled, avatarEnabled)

  return (
    <Badge
      variant="outline"
      data-slot="condition-badge"
      data-condition={meta.key}
      className={cn(
        'gap-1.5 rounded-full border-border bg-card font-medium text-foreground',
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs',
        className
      )}
    >
      <span
        data-slot="condition-swatch"
        className={cn('size-2 shrink-0 rounded-full', meta.swatchClassName)}
        aria-hidden="true"
      />
      <span key={meta.key} data-slot="condition-label">
        {compact ? meta.shortLabel : meta.label}
      </span>
    </Badge>
  )
}
