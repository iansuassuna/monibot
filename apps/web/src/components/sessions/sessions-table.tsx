'use client'

import type { TutoringSessionStatus } from '@monibot/types'
import { CalendarClock, ClipboardList, Search, Video } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { getConditionMeta } from '@/components/domain/condition-badge'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Kbd } from '@/components/ui/kbd'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useEndSession, useSessionParticipants, useSessions } from '@/hooks/queries/sessions'
import { describeError } from '@/lib/errors'
import { ParticipantsCell } from './participants-cell'
import { ConditionBadges, SessionStatusBadge } from './session-badges'

type StatusFilter = 'all' | TutoringSessionStatus
type ConditionFilter = 'all' | 'rag-avatar' | 'rag-audio' | 'llm-avatar' | 'llm-audio'

const CONDITION_FILTERS = [
  { key: 'rag-avatar', label: 'RAG+Av', swatchClass: 'bg-chart-1' },
  { key: 'rag-audio', label: 'RAG+Áud', swatchClass: 'bg-chart-2' },
  { key: 'llm-avatar', label: 'SR+Av', swatchClass: 'bg-chart-3' },
  { key: 'llm-audio', label: 'SR+Áud', swatchClass: 'bg-chart-4' },
] as const

const dateFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

export function SessionsTable() {
  const sessions = useSessions()
  const participants = useSessionParticipants()
  const endSession = useEndSession()
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [conditionFilter, setConditionFilter] = useState<ConditionFilter>('all')
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)

  // Press `/` outside inputs to focus the session search bar.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      event.preventDefault()
      searchRef.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const allSessions = sessions.data ?? []
  const counts = {
    all: allSessions.length,
    active: allSessions.filter((item) => item.status === 'active').length,
    scheduled: allSessions.filter((item) => item.status === 'scheduled').length,
    ended: allSessions.filter((item) => item.status === 'ended').length,
  }

  const normalizedQuery = query.trim().toLowerCase()
  const filteredSessions = allSessions.filter((session) => {
    if (statusFilter !== 'all' && session.status !== statusFilter) return false
    if (conditionFilter !== 'all') {
      const condition = getConditionMeta(session.ragEnabled, session.avatarEnabled)
      if (condition.key !== conditionFilter) return false
    }
    if (normalizedQuery.length > 0) {
      const hay = `${session.title} ${session.matrixRoomId ?? ''}`.toLowerCase()
      if (!hay.includes(normalizedQuery)) return false
    }
    return true
  })

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            type="single"
            value={statusFilter}
            onValueChange={(value) => {
              if (value) setStatusFilter(value as StatusFilter)
            }}
            variant="outline"
            size="sm"
            aria-label="Filtrar por status"
          >
            <ToggleGroupItem value="all" className="tabular-nums">
              Todas ({counts.all})
            </ToggleGroupItem>
            <ToggleGroupItem value="active" className="tabular-nums">
              Ativas ({counts.active})
            </ToggleGroupItem>
            <ToggleGroupItem value="scheduled" className="tabular-nums">
              Agendadas ({counts.scheduled})
            </ToggleGroupItem>
            <ToggleGroupItem value="ended" className="tabular-nums">
              Encerradas ({counts.ended})
            </ToggleGroupItem>
          </ToggleGroup>

          <ToggleGroup
            type="single"
            value={conditionFilter === 'all' ? '' : conditionFilter}
            onValueChange={(value) => {
              setConditionFilter(value ? (value as ConditionFilter) : 'all')
            }}
            variant="outline"
            size="sm"
            aria-label="Filtrar por condição 2×2"
          >
            {CONDITION_FILTERS.map((item) => (
              <ToggleGroupItem key={item.key} value={item.key} className="gap-1.5 text-xs">
                <span className={`size-2 shrink-0 rounded-full ${item.swatchClass}`} aria-hidden />
                {item.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <InputGroup className="w-full sm:w-56">
          <InputGroupAddon align="inline-start">
            <Search className="size-3.5" aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            ref={searchRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar sessão…"
            aria-label="Buscar sessão"
          />
          <InputGroupAddon align="inline-end">
            <Kbd>/</Kbd>
          </InputGroupAddon>
        </InputGroup>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
          <CardTitle className="text-base">Sessões</CardTitle>
          <span className="font-mono text-muted-foreground text-xs tabular-nums">
            {filteredSessions.length} de {allSessions.length}
          </span>
        </CardHeader>
        <CardContent>
          {sessions.isPending ? (
            <Skeleton className="h-32 w-full" />
          ) : sessions.error ? (
            <Alert variant="destructive">{describeError(sessions.error)}</Alert>
          ) : filteredSessions.length === 0 ? (
            <Empty className="border py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <CalendarClock aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>
                  {allSessions.length === 0
                    ? 'Nenhuma sessão criada ainda'
                    : 'Nenhuma sessão encontrada'}
                </EmptyTitle>
                <EmptyDescription>
                  {allSessions.length === 0
                    ? 'Use o botão "Nova sessão" acima para configurar a primeira sala do estudo.'
                    : 'Ajuste os filtros de status, condição 2×2 ou o termo de busca.'}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead>Título</TableHead>
                  <TableHead>Condição 2×2</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Quem entrou</TableHead>
                  <TableHead className="text-right">Criada em</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSessions.map((session) => (
                  <TableRow key={session.id} className="h-10">
                    <TableCell className="max-w-64 whitespace-normal break-words font-medium">
                      {session.title}
                      {session.matrixRoomId && (
                        <span className="block font-mono text-muted-foreground text-xs">
                          {session.matrixRoomId}
                          {session.e2eeEnabled && (
                            <span className="font-sans"> · chamada criptografada</span>
                          )}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <ConditionBadges
                        ragEnabled={session.ragEnabled}
                        avatarEnabled={session.avatarEnabled}
                      />
                    </TableCell>
                    <TableCell>
                      <SessionStatusBadge status={session.status} />
                    </TableCell>
                    <TableCell>
                      <ParticipantsCell
                        participants={participants.data?.filter(
                          ({ sessionId }) => sessionId === session.id
                        )}
                      />
                    </TableCell>
                    <TableCell className="text-right font-mono text-muted-foreground text-xs tabular-nums">
                      {dateFormatter.format(new Date(session.createdAt))}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1.5">
                        {session.status !== 'ended' && (
                          <Button asChild size="sm" variant="outline">
                            <Link href={`/room/${session.id}`}>
                              <Video aria-hidden="true" />
                              Sala
                            </Link>
                          </Button>
                        )}
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/evaluation/${session.id}`}>
                            <ClipboardList aria-hidden="true" />
                            Avaliação
                          </Link>
                        </Button>
                        {session.status !== 'ended' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={endSession.isPending}
                            onClick={() => endSession.mutate(session.id)}
                          >
                            Encerrar
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {participants.error && (
            <Alert variant="destructive" className="mt-4">
              Não foi possível carregar quem entrou nas sessões. {describeError(participants.error)}
            </Alert>
          )}
          {endSession.error && (
            <Alert variant="destructive" className="mt-4">
              {describeError(endSession.error)}
            </Alert>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
