import Link from 'next/link'
import { getServerSession } from '@/lib/server-session'
import { BrandLink } from './brand-link'
import { SignOutButton } from './sign-out-button'
import { ThemeToggle } from './theme-toggle'

export async function SiteHeader() {
  const session = await getServerSession()

  return (
    <header className="sticky top-0 z-40 h-14 border-b border-border bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-full max-w-7xl items-center gap-6 px-4 lg:px-6">
        <BrandLink href="/" />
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
