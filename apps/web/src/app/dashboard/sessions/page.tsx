import type { Metadata } from 'next'
import { CreateSessionForm } from '@/components/sessions/create-session-form'
import { SessionsTable } from '@/components/sessions/sessions-table'

export const metadata: Metadata = { title: 'Sessões' }

export default function SessionsPage() {
  return (
    <>
      <CreateSessionForm>
        <h1 className="font-semibold text-2xl tracking-tight">Sessões experimentais</h1>
        <p className="text-muted-foreground text-sm">
          Gerencie salas de monitoria do estudo fatorial 2×2 (RAG × Avatar).
        </p>
      </CreateSessionForm>
      <SessionsTable />
    </>
  )
}
