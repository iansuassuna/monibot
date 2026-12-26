'use client'

import {
  AccessibleLikertRow,
  type AccessibleLikertRowProps,
  likertItemAnchorId,
} from '@/components/domain/accessible-likert-row'

type LikertScaleProps = Omit<AccessibleLikertRowProps, 'id'> & { id?: string }

/** Backwards-compatible wrapper delegating to the v2.0 `AccessibleLikertRow` domain composite. */
export function LikertScale({ id, name, ...props }: LikertScaleProps) {
  return <AccessibleLikertRow id={id ?? likertItemAnchorId(name)} name={name} {...props} />
}
