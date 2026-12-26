import { ArrowLeft } from 'lucide-react'
import Link from 'next/link'
import { Separator } from '@/components/ui/separator'
import { getServerSession } from '@/lib/server-session'
import { BrandLink } from './brand-link'
import { SignOutButton } from './sign-out-button'
import { ThemeToggle } from './theme-toggle'

interface SiteHeaderProps {
  /** Adds the link back to the student's list of sessions. */
  sessionsLink?: boolean
}

export async function SiteHeader({ sessionsLink = false }: SiteHeaderProps) {
  const session = await getServerSession()

  return (
    <header className="sticky top-0 z-40 h-14 border-b border-border bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-full max-w-7xl items-center gap-6 px-4 lg:px-6">
        {sessionsLink ? (
          <div className="flex shrink-0 items-center gap-3 md:gap-5">
            <BrandLink href="/" className="max-md:[&>span]:sr-only" />
            <Separator
              orientation="vertical"
              className="h-4 data-vertical:self-center max-md:hidden"
            />
            <Link
              href="/"
              className="flex min-h-8 items-center gap-2 rounded-md px-2 text-muted-foreground text-sm outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              <span className="max-md:sr-only">Minhas monitorias</span>
            </Link>
          </div>
        ) : (
          <BrandLink href="/" />
        )}
        <div className="ml-auto flex min-w-0 items-center gap-3 text-sm">
          <ThemeToggle />
          {session ? (
            <>
              <span className="hidden truncate text-muted-foreground sm:inline">
                {session.user.name}
              </span>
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
