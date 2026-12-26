import type { Metadata } from 'next'
import Link from 'next/link'
import { SiteHeader } from '@/components/layout/site-header'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Página não encontrada' }

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-2xl flex-col items-start gap-6 px-4 py-10">
        <div>
          <h1 className="font-semibold text-2xl">Página não encontrada</h1>
          <p className="text-muted-foreground">O endereço não existe ou foi alterado.</p>
        </div>
        <Button asChild>
          <Link href="/">Voltar ao início</Link>
        </Button>
      </main>
    </>
  )
}
