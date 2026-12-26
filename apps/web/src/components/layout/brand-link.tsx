import Link from 'next/link'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

/** The MoniBot logo alone, decorative and not a link. */
export function BrandMark() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="28" height="28" rx="8" fill="#3b5bdb" />
      <line
        x1="14"
        y1="5.5"
        x2="14"
        y2="8.5"
        stroke="#ffffff"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <circle cx="14" cy="4.75" r="1.25" fill="#ffffff" />
      <rect
        x="7.5"
        y="8.5"
        width="13"
        height="10.5"
        rx="3.25"
        stroke="#ffffff"
        strokeWidth="1.75"
      />
      <circle cx="11.5" cy="13.5" r="1.25" fill="#ffffff" />
      <circle cx="16.5" cy="13.5" r="1.25" fill="#ffffff" />
      <path d="M11 21.5H17" stroke="#ffffff" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  )
}

/** MoniBot logo and name as a link. Inside a sidebar collapsed to icons, only the logo shows. */
export function BrandLink({ className, ...props }: Omit<ComponentProps<typeof Link>, 'children'>) {
  return (
    <Link
      className={cn(
        'flex items-center gap-2.5 rounded-md font-semibold text-[15px] text-foreground tracking-[-0.02em] outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        className
      )}
      {...props}
    >
      <BrandMark />
      <span className="group-data-[collapsible=icon]:sr-only">MoniBot</span>
    </Link>
  )
}
