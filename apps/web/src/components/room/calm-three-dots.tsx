import { cn } from '@/lib/utils'

const DOTS = [
  { cx: 3, delay: undefined },
  { cx: 10, delay: '[animation-delay:220ms]' },
  { cx: 17, delay: '[animation-delay:440ms]' },
]

/** Still on wide screens, where the header's pill already shows the same activity moving. */
export function CalmThreeDots() {
  return (
    <svg
      width="20"
      height="8"
      viewBox="0 0 20 8"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      {DOTS.map(({ cx, delay }) => (
        <circle
          key={cx}
          cx={cx}
          cy="4"
          r="2"
          fill="currentColor"
          className={cn('max-sm:animate-pulse motion-reduce:animate-none', delay)}
        />
      ))}
    </svg>
  )
}
