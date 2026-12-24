'use client'

import { Alert } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { useSessionSummary } from '@/hooks/queries/sessions'
import { describeError } from '@/lib/errors'
import { ElementCallRoom } from './element-call-room'

/** The session's call, once the session is known to be open. */
export function TutoringRoom({ sessionId }: { sessionId: string }) {
  const session = useSessionSummary(sessionId)

  if (session.isPending) return <Skeleton className="mx-auto mt-16 h-64 w-full max-w-md" />
  if (session.error) {
    return (
      <Alert variant="destructive" className="mx-auto mt-16 max-w-md">
        {describeError(session.error)}
      </Alert>
    )
  }
  if (session.data.status === 'ended') {
    return (
      <Alert className="mx-auto mt-16 max-w-md">
        Esta monitoria já foi encerrada.{' '}
        <a className="text-primary underline" href={`/evaluation/${sessionId}`}>
          Responder a avaliação
        </a>
      </Alert>
    )
  }
  if (session.data.callClient !== 'element_call') {
    return (
      <Alert className="mx-auto mt-16 max-w-md">
        Esta sessão é de uma versão anterior do MoniBot e não pode mais ser aberta. Peça uma nova ao
        pesquisador.
      </Alert>
    )
  }
  return <ElementCallRoom sessionId={sessionId} sessionTitle={session.data.title} />
}
