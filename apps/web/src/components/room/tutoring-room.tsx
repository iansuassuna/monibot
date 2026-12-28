'use client'

import { AlertCircle, ArrowRight, CheckCircle2, Info } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useSessionSummary } from '@/hooks/queries/sessions'
import { describeError, SESSION_OUTDATED_MESSAGE } from '@/lib/errors'
import { ElementCallRoom } from './element-call-room'

interface TutoringRoomProps {
  sessionId: string
  /** Rendered on the server. Every state shows it except the open call, which has its own header. */
  siteHeader: ReactNode
}

function RoomScreen({ siteHeader, children }: { siteHeader: ReactNode; children: ReactNode }) {
  return (
    <>
      {siteHeader}
      <div className="flex min-h-[calc(100dvh-3.5rem)] items-center justify-center px-4 py-6 sm:px-6">
        {children}
      </div>
    </>
  )
}

/** The session's call, once the session is known to be open. */
export function TutoringRoom({ sessionId, siteHeader }: TutoringRoomProps) {
  const session = useSessionSummary(sessionId)

  if (session.isPending) {
    return (
      <RoomScreen siteHeader={siteHeader}>
        {/* As tall as the entry screen with a two-line title, and the margin is its line of help:
            centered, a shorter card would jump. */}
        <Card
          aria-busy="true"
          aria-label="Carregando sala de monitoria"
          className="mb-9 w-full max-w-lg gap-5 rounded-xl p-6 sm:p-7"
        >
          <div className="flex items-center gap-2">
            <Skeleton className="h-6.5 w-28 rounded-full" />
            <Skeleton className="h-6.5 w-32 rounded-full" />
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex h-15 flex-col justify-around">
              <Skeleton className="h-5.5 w-4/5" />
              <Skeleton className="h-5.5 w-1/2" />
            </div>
            <div className="flex h-9 items-center sm:h-4.5">
              <Skeleton className="h-3.5 w-3/5" />
            </div>
          </div>
          <div className="flex h-20 flex-col justify-around sm:h-10">
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-3/4" />
          </div>
          <Skeleton className="h-68 w-full rounded-xl sm:h-46.5" />
          <div className="flex flex-col gap-2.5">
            <Skeleton className="h-25 w-full rounded-xl sm:h-16" />
            <Skeleton className="h-34 w-full rounded-xl sm:h-25" />
          </div>
          <Skeleton className="h-11 w-full rounded-lg" />
        </Card>
      </RoomScreen>
    )
  }

  if (session.error) {
    return (
      <RoomScreen siteHeader={siteHeader}>
        <Card className="w-full max-w-lg rounded-xl p-6 sm:p-7">
          <Alert variant="destructive" className="rounded-xl px-3.5 py-3">
            <AlertCircle aria-hidden="true" className="size-4" />
            <AlertTitle className="font-semibold text-sm">
              Não foi possível abrir a monitoria
            </AlertTitle>
            <AlertDescription>{describeError(session.error)}</AlertDescription>
          </Alert>
        </Card>
      </RoomScreen>
    )
  }

  if (session.data.status === 'ended') {
    return (
      <RoomScreen siteHeader={siteHeader}>
        <Card className="w-full max-w-lg rounded-xl">
          <CardHeader className="gap-2">
            <Badge
              variant="secondary"
              className="gap-1.5 rounded-full px-2.5 py-1 font-medium text-xs"
            >
              <CheckCircle2 aria-hidden="true" className="size-3.5 text-success" />
              Monitoria encerrada
            </Badge>
            <CardTitle className="font-semibold text-xl tracking-[-0.02em]">
              {session.data.title}
            </CardTitle>
            <CardDescription className="text-pretty leading-5">
              Esta sessão de monitoria já foi concluída. Para finalizar sua participação no estudo,
              responda à avaliação rápida da experiência.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Button asChild size="lg" className="h-11 w-full rounded-lg font-medium text-sm">
              <Link href={`/evaluation/${sessionId}`}>
                <span>Responder à avaliação</span>
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </RoomScreen>
    )
  }

  if (session.data.callClient !== 'element_call') {
    return (
      <RoomScreen siteHeader={siteHeader}>
        <Card className="w-full max-w-lg rounded-xl">
          <CardHeader className="gap-2">
            <Badge
              variant="warning"
              className="gap-1.5 rounded-full px-2.5 py-1 font-medium text-xs"
            >
              Sessão de versão anterior
            </Badge>
            <CardTitle className="font-semibold text-xl tracking-[-0.02em]">
              {session.data.title}
            </CardTitle>
            <CardDescription className="text-pretty leading-5">
              {SESSION_OUTDATED_MESSAGE}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Alert className="rounded-xl border-border bg-muted/40 px-3.5 py-3">
              <Info aria-hidden="true" className="size-4 text-muted-foreground" />
              <AlertDescription className="text-xs leading-4">
                Solicite uma nova sessão de monitoria ao pesquisador responsável pela turma.
              </AlertDescription>
            </Alert>
          </CardContent>
        </Card>
      </RoomScreen>
    )
  }

  return (
    <ElementCallRoom
      sessionId={sessionId}
      siteHeader={siteHeader}
      sessionTitle={session.data.title}
      sessionStatus={session.data.status}
    />
  )
}
