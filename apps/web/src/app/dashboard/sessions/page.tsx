import type { Metadata } from 'next'
import { CreateSession } from '@/components/sessions/create-session-dialog'
import { SessionsTable } from '@/components/sessions/sessions-table'

export const metadata: Metadata = { title: 'Sessões' }

export default function SessionsPage() {
  return (
    <>
      <CreateSession>
        <h1 className="font-semibold text-2xl tracking-tight">Sessões experimentais</h1>
        <p className="text-muted-foreground text-sm">
          Gerencie salas de monitoria do estudo fatorial 2×2 (RAG × Avatar).
        </p>
      </CreateSession>
      <SessionsTable />
    </>
  )
}
