import type { ReactNode } from 'react'
import { CollapsibleContent } from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'

interface CollapsibleRevealProps {
  children: ReactNode
  /** For the content, inside the part that grows: a gap above it must close with it. */
  className?: string
}

/**
 * `CollapsibleContent` that opens and closes to the height of its content, and turns around halfway
 * when interrupted. The content stays mounted; closed, it is out of the tab order and hidden from
 * screen readers. A chevron inside can turn with it through `collapsible-reveal-chevron`.
 */
export function CollapsibleReveal({ children, className }: CollapsibleRevealProps) {
  return (
    // Radix zeroes the transitions of its own element to measure it, so they are on the one inside.
    <CollapsibleContent forceMount>
      <div className="collapsible-reveal">
        <div className="collapsible-reveal-clip">
          <div className={cn('collapsible-reveal-content', className)}>{children}</div>
        </div>
      </div>
    </CollapsibleContent>
  )
}
