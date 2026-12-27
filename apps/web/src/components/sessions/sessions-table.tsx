'use client'

import type { SessionParticipant } from '@monibot/types'
import { CalendarClock, Search } from 'lucide-react'
import { useRef } from 'react'
import { getConditionMeta } from '@/components/domain/condition-badge'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Kbd } from '@/components/ui/kbd'
import { Separator } from '@/components/ui/separator'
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
import {
  useEndSession,
  useSessionParticipants,
  useSessions,
  useSessionTurnCounts,
} from '@/hooks/queries/sessions'
import { usePageShortcut } from '@/hooks/use-page-shortcut'
import { describeError } from '@/lib/errors'
import { describeRange, paginate } from '@/lib/pagination'
import { cn } from '@/lib/utils'
import {
  type ConditionFilter,
  matchesFilters,
  type StatusFilter,
  useSessionFiltersStore,
} from '@/stores/session-filters-store'
import { ParticipantsCell } from './participants-cell'
import { SessionActions } from './session-actions'
import { ConditionText, SessionPipelineText, SessionStatusBadge } from './session-badges'

const STATUS_FILTERS = [
  { key: 'all', label: 'Todas' },
  { key: 'active', label: 'Ativas' },
  { key: 'scheduled', label: 'Agendadas' },
  { key: 'ended', label: 'Encerradas' },
] as const satisfies { key: StatusFilter; label: string }[]

const CONDITION_FILTERS = [
  getConditionMeta(true, true),
  getConditionMeta(true, false),
  getConditionMeta(false, true),
  getConditionMeta(false, false),
]

const PAGE_SIZE = 20

const FILTER_PILL =
  'rounded-full bg-card text-muted-foreground tabular-nums data-[state=on]:border-transparent data-[state=on]:bg-accent data-[state=on]:text-accent-foreground'

const dateFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

function groupBySession(participants: SessionParticipant[]) {
  const groups = new Map<string, SessionParticipant[]>()
  for (const participant of participants) {
    const group = groups.get(participant.sessionId)
    if (group) group.push(participant)
    else groups.set(participant.sessionId, [participant])
  }
  return groups
}

/** Unknown is not 0. */
function MissingCount({ loading }: { loading: boolean }) {
  return (
    <span className="text-muted-foreground">
      <span aria-hidden="true">{loading ? '…' : '—'}</span>
      <span className="sr-only">{loading ? 'Carregando' : 'Indisponível'}</span>
    </span>
  )
}

export function SessionsTable() {
  const sessions = useSessions()
  const participants = useSessionParticipants()
  const turnCounts = useSessionTurnCounts()
  const endSession = useEndSession()
  const filters = useSessionFiltersStore()
  const searchRef = useRef<HTMLInputElement>(null)

  usePageShortcut('/', () => searchRef.current?.focus())

  const allSessions = sessions.data ?? []
  const countOf = (status: StatusFilter) =>
    status === 'all'
      ? allSessions.length
      : allSessions.filter((session) => session.status === status).length

  const filteredSessions = allSessions.filter((session) => matchesFilters(session, filters))
  const page = paginate(filteredSessions, filters.page, PAGE_SIZE)
  const participantsBySession = participants.data && groupBySession(participants.data)
  const turnsBySession =
    turnCounts.data && new Map(turnCounts.data.map((row) => [row.sessionId, row.turnCount]))
  const filteredTurns =
    turnsBySession &&
    filteredSessions.reduce((sum, session) => sum + (turnsBySession.get(session.id) ?? 0), 0)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            type="single"
            value={filters.status}
            onValueChange={(value) => {
              if (value) filters.filter({ status: value as StatusFilter })
            }}
            variant="outline"
            size="sm"
            spacing={1}
            className="flex-wrap"
            aria-label="Filtrar por status"
          >
            {STATUS_FILTERS.map(({ key, label }) => (
              <ToggleGroupItem key={key} value={key} className={FILTER_PILL}>
                {label}
                {sessions.data && ` (${countOf(key)})`}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <Separator
            orientation="vertical"
            className="hidden h-4 data-vertical:self-center xl:block"
          />

          <ToggleGroup
            type="single"
            value={filters.condition === 'all' ? '' : filters.condition}
            onValueChange={(value) => {
              filters.filter({ condition: value ? (value as ConditionFilter) : 'all' })
            }}
            variant="outline"
            size="sm"
            spacing={1}
            className="flex-wrap"
            aria-label="Filtrar por condição 2×2"
          >
            {CONDITION_FILTERS.map(({ key, label, shortLabel, swatchClassName }) => (
              <ToggleGroupItem
                key={key}
                value={key}
                title={label}
                className={cn(FILTER_PILL, 'gap-1.5')}
              >
                <span
                  className={cn('size-2 shrink-0 rounded-full', swatchClassName)}
                  aria-hidden="true"
                />
                {shortLabel}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <InputGroup className="w-full bg-card sm:w-56">
          <InputGroupAddon align="inline-start">
            <Search className="size-3.5" aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            ref={searchRef}
            type="search"
            value={filters.query}
            onChange={(event) => {
              filters.filter({ query: event.target.value })
            }}
            placeholder="Buscar sessão…"
            aria-label="Buscar sessão"
          />
          <InputGroupAddon align="inline-end">
            <Kbd>/</Kbd>
          </InputGroupAddon>
        </InputGroup>
      </div>

      {participants.error && (
        <Alert variant="destructive">
          Não foi possível carregar quem entrou nas sessões. {describeError(participants.error)}
        </Alert>
      )}
      {turnCounts.error && (
        <Alert variant="destructive">
          Não foi possível carregar os turnos das sessões. {describeError(turnCounts.error)}
        </Alert>
      )}
      {endSession.error && <Alert variant="destructive">{describeError(endSession.error)}</Alert>}

      {sessions.isPending ? (
        <Skeleton className="h-32 w-full rounded-xl" />
      ) : sessions.error ? (
        <Alert variant="destructive">{describeError(sessions.error)}</Alert>
      ) : (
        <Card className="gap-0 py-0">
          {filteredSessions.length === 0 ? (
            <Empty className="py-10">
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
            <Table className="min-w-5xl">
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead className="h-9 pl-4 text-xs">Sessão</TableHead>
                  <TableHead className="h-9 text-xs">Condição 2×2</TableHead>
                  <TableHead className="h-9 text-xs">Pipeline</TableHead>
                  <TableHead className="h-9 text-xs">Status</TableHead>
                  <TableHead className="h-9 text-right text-xs">Participantes</TableHead>
                  <TableHead className="h-9 text-right text-xs">Turnos</TableHead>
                  <TableHead className="h-9 text-right text-xs">Criada em</TableHead>
                  <TableHead className="h-9 pr-4 text-right text-xs">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {page.items.map((session) => (
                  <TableRow key={session.id} className="h-9">
                    <TableCell
                      title={session.title}
                      className="w-full max-w-0 truncate py-0 pl-4 font-medium"
                    >
                      {session.title}
                    </TableCell>
                    <TableCell className="py-0">
                      <ConditionText
                        ragEnabled={session.ragEnabled}
                        avatarEnabled={session.avatarEnabled}
                      />
                    </TableCell>
                    <TableCell className="py-0">
                      <SessionPipelineText session={session} />
                    </TableCell>
                    <TableCell className="py-0">
                      <SessionStatusBadge status={session.status} />
                    </TableCell>
                    <TableCell className="py-0 text-right font-mono text-xs tabular-nums">
                      {participantsBySession ? (
                        <ParticipantsCell
                          sessionTitle={session.title}
                          participants={participantsBySession.get(session.id) ?? []}
                        />
                      ) : (
                        <MissingCount loading={participants.isPending} />
                      )}
                    </TableCell>
                    <TableCell className="py-0 text-right font-mono text-xs tabular-nums">
                      {turnsBySession ? (
                        (turnsBySession.get(session.id) ?? 0)
                      ) : (
                        <MissingCount loading={turnCounts.isPending} />
                      )}
                    </TableCell>
                    <TableCell className="py-0 text-right font-mono text-muted-foreground text-xs tabular-nums">
                      {dateFormatter.format(new Date(session.createdAt))}
                    </TableCell>
                    <TableCell className="py-0 pr-4">
                      <SessionActions
                        session={session}
                        ending={endSession.isPending}
                        onEnd={() => endSession.mutate(session.id)}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-border border-t px-4 py-2">
            <p role="status" className="text-muted-foreground text-xs tabular-nums">
              {describeRange(page, filteredSessions.length, ['sessão', 'sessões'])}
              {filteredTurns !== undefined &&
                ` · ${filteredTurns} ${filteredTurns === 1 ? 'turno válido' : 'turnos válidos'}`}
            </p>
            <div className="flex gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page.page === 1}
                onClick={() => filters.setPage(page.page - 1)}
              >
                Anterior
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page.page === page.pageCount}
                onClick={() => filters.setPage(page.page + 1)}
              >
                Próxima
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  )
}
