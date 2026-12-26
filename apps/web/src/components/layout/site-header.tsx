import Link from 'next/link'
import { getServerSession } from '@/lib/server-session'
import { SignOutButton } from './sign-out-button'
import { ThemeToggle } from './theme-toggle'

const RESEARCHER_LINKS = [
  { href: '/dashboard/sessions', label: 'Sessões' },
  { href: '/dashboard/knowledge', label: 'Base de conhecimento' },
  { href: '/dashboard/analytics', label: 'Métricas' },
] as const

export async function SiteHeader() {
  const session = await getServerSession()
  const isResearcher = session?.user.role === 'researcher'

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4 lg:px-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-md font-semibold text-[15px] text-foreground tracking-[-0.02em] outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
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
          <span>MoniBot</span>
        </Link>
        {isResearcher && (
          <nav
            aria-label="Navegação do laboratório"
            className="hidden items-center gap-4 text-muted-foreground text-sm md:flex"
          >
            {RESEARCHER_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="rounded-md px-1.5 py-1 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {link.label}
              </Link>
            ))}
          </nav>
        )}
        <div className="ml-auto flex items-center gap-3 text-sm">
          <ThemeToggle />
          {session ? (
            <>
              <span className="hidden text-muted-foreground sm:inline">{session.user.name}</span>
              <SignOutButton />
            </>
          ) : (
            <Link href="/sign-in" className="font-medium text-primary hover:underline">
              Entrar
            </Link>
          )}
        </div>
      </div>
    </header>
  )
}
