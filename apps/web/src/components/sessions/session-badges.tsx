import type { TutoringSessionStatus } from '@monibot/types'
import { getConditionMeta } from '@/components/domain/condition-badge'
import { Badge } from '@/components/ui/badge'
import { SESSION_STATUS_LABELS } from '@/lib/labels'
import { cn } from '@/lib/utils'

const STATUS_VARIANT = {
  scheduled: 'outline',
  active: 'success',
  ended: 'secondary',
} as const satisfies Record<TutoringSessionStatus, 'secondary' | 'success' | 'outline'>

export function SessionStatusBadge({ status }: { status: TutoringSessionStatus }) {
  return (
    <Badge
      variant={STATUS_VARIANT[status]}
      className={cn('rounded-full', status === 'ended' && 'text-muted-foreground')}
    >
      {SESSION_STATUS_LABELS[status]}
    </Badge>
  )
}

/** A session's 2x2 condition as a colored dot and text, for table rows. Researchers only. */
export function ConditionText({
  ragEnabled,
  avatarEnabled,
}: {
  ragEnabled: boolean
  avatarEnabled: boolean
}) {
  const { label, swatchClassName } = getConditionMeta(ragEnabled, avatarEnabled)
  return (
    <span className="flex items-center gap-2">
      <span className={cn('size-2 shrink-0 rounded-full', swatchClassName)} aria-hidden="true" />
      {label}
    </span>
  )
}
