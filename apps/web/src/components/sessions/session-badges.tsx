import type { TutoringSessionStatus } from '@monibot/types'
import { ConditionBadge } from '@/components/domain/condition-badge'
import { Badge } from '@/components/ui/badge'
import { SESSION_STATUS_LABELS } from '@/lib/labels'

const STATUS_VARIANT = {
  scheduled: 'secondary',
  active: 'success',
  ended: 'outline',
} as const satisfies Record<TutoringSessionStatus, 'secondary' | 'success' | 'outline'>

export function SessionStatusBadge({ status }: { status: TutoringSessionStatus }) {
  return (
    <Badge variant={STATUS_VARIANT[status]} className="rounded-full">
      {SESSION_STATUS_LABELS[status]}
    </Badge>
  )
}

export function ConditionBadges({
  ragEnabled,
  avatarEnabled,
}: {
  ragEnabled: boolean
  avatarEnabled: boolean
}) {
  return <ConditionBadge ragEnabled={ragEnabled} avatarEnabled={avatarEnabled} />
}
