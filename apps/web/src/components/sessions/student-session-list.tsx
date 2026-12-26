'use client'

import { AlertCircle, ArrowRight, CalendarClock, Mic } from 'lucide-react'
import Link from 'next/link'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { useOpenSessions } from '@/hooks/queries/sessions'
import { describeError } from '@/lib/errors'

/** Open sessions a student can join. Strictly blinded: zero experimental condition hints. */
export function StudentSessionList() {
  const sessions = useOpenSessions()

  if (sessions.isPending) {
    return (
      <output
        className="grid gap-4 sm:grid-cols-2"
        aria-busy="true"
        aria-label="Carregando monitorias"
      >
        <Card className="gap-4 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-5 w-24 rounded-full" />
          </div>
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-10 w-full rounded-lg" />
        </Card>
        <Card className="gap-4 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-5 w-24 rounded-full" />
          </div>
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-10 w-full rounded-lg" />
        </Card>
      </output>
    )
  }

  if (sessions.error) {
    return (
      <Alert variant="destructive" className="rounded-xl">
        <AlertCircle aria-hidden="true" className="size-4" />
        <AlertTitle className="font-semibold text-sm">
          Não foi possível carregar as monitorias
        </AlertTitle>
        <AlertDescription>{describeError(sessions.error)}</AlertDescription>
      </Alert>
    )
  }

  if (sessions.data.length === 0) {
    return (
      <Empty className="border border-border bg-card py-12">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CalendarClock aria-hidden="true" className="size-4 text-muted-foreground" />
          </EmptyMedia>
          <EmptyTitle>Nenhuma monitoria disponível agora</EmptyTitle>
          <EmptyDescription>
            Volte no horário combinado com a turma para iniciar sua sessão por voz com o MoniBot.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {sessions.data.map((session) => (
        <Card
          key={session.id}
          className="justify-between rounded-xl ring-1 ring-foreground/10 transition-colors hover:ring-primary/35"
        >
          <CardHeader className="gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {session.status === 'active' ? (
                <Badge
                  variant="success"
                  className="gap-1.5 rounded-full px-2.5 py-0.5 font-medium text-xs"
                >
                  <span
                    aria-hidden="true"
                    className="size-1.5 animate-pulse rounded-full bg-success"
                  />
                  Em andamento
                </Badge>
              ) : (
                <Badge
                  variant="secondary"
                  className="rounded-full px-2.5 py-0.5 font-medium text-xs"
                >
                  Agendada
                </Badge>
              )}
              <Badge
                variant="secondary"
                className="rounded-full bg-muted px-2.5 py-0.5 font-medium text-muted-foreground text-xs"
              >
                Sessão de pesquisa
              </Badge>
            </div>
            <CardTitle className="text-balance font-semibold text-base tracking-[-0.015em]">
              {session.title}
            </CardTitle>
            <CardDescription>Fundamentos de Programação · Monitoria por voz</CardDescription>
          </CardHeader>
          <CardFooter className="border-t-0 bg-transparent pt-0">
            <Button asChild size="lg" className="h-10 w-full rounded-lg font-medium text-sm">
              <Link href={`/room/${session.id}`}>
                <Mic aria-hidden="true" className="size-4" />
                <span>Entrar na monitoria</span>
                <ArrowRight aria-hidden="true" className="ml-auto size-4" />
              </Link>
            </Button>
          </CardFooter>
        </Card>
      ))}
    </div>
  )
}
