'use client'

import type { Connection, ConnectionList } from '@monibot/types'
import {
  Cable,
  EllipsisVertical,
  KeyRound,
  Link2,
  Pencil,
  Plus,
  Power,
  PowerOff,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Alert } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  useConnections,
  useConnectionsInTest,
  useSaveConnection,
  useTestConnection,
} from '@/hooks/queries/connections'
import { connectionStatus, STAGE_LABELS, serviceName, stagesFound } from '@/lib/connections'
import { describeError } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { ConnectionDialog, type ConnectionTask } from './connection-dialog'

const testedAtFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
})

const listFormatter = new Intl.ListFormat('pt-BR')

/** The services the pipelines run on: the environment's, read-only, and the researchers' own. */
export function ConnectionsPanel() {
  const { data, error, isPending, refetch } = useConnections()
  const [task, setTask] = useState<ConnectionTask>()

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-semibold text-2xl tracking-tight">Conexões</h1>
          <p className="text-muted-foreground text-sm">
            Os serviços de voz e de LLM que as pipelines usam.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          disabled={!data?.canAdd}
          onClick={() => setTask({ kind: 'create' })}
        >
          <Plus aria-hidden="true" />
          Nova conexão
        </Button>
      </div>

      {data && !data.canAdd && (
        <Alert>
          Para adicionar conexões, quem cuida do servidor precisa definir CONNECTIONS_KEYS, a chave
          que cifra as credenciais.
        </Alert>
      )}

      {error && (
        <Alert variant="destructive" className="flex flex-wrap items-center gap-3">
          {describeError(error)}
          <Button type="button" size="sm" variant="outline" onClick={() => refetch()}>
            Tentar novamente
          </Button>
        </Alert>
      )}

      {isPending ? (
        <Skeleton className="h-48 w-full rounded-xl" />
      ) : (
        data && (
          <>
            <ConnectionsCard
              title="Desta instalação"
              description="Definidas por quem instalou o MoniBot. Aqui, só para leitura e teste."
              connections={data.connections.filter(({ source }) => source === 'environment')}
              usage={data.usage}
              onTask={setTask}
            />
            <ConnectionsCard
              title="Adicionadas aqui"
              description="Podem ser mudadas a qualquer momento, sem reinstalar o MoniBot."
              connections={data.connections.filter(({ source }) => source === 'managed')}
              usage={data.usage}
              onTask={setTask}
            />
          </>
        )
      )}

      <ConnectionDialog task={task} onClose={() => setTask(undefined)} />
    </>
  )
}

interface ConnectionsCardProps {
  title: string
  description: string
  connections: readonly Connection[]
  usage: ConnectionList['usage']
  onTask: (task: ConnectionTask) => void
}

function ConnectionsCard({ title, description, connections, usage, onTask }: ConnectionsCardProps) {
  const inTest = useConnectionsInTest()
  return (
    <Card className="gap-0 py-0">
      <div className="px-4 py-3">
        <h2 className="font-semibold text-base">{title}</h2>
        <p className="text-[13px] text-muted-foreground">{description}</p>
      </div>
      {connections.length === 0 ? (
        <Empty className="py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Cable aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Nenhuma conexão adicionada</EmptyTitle>
            <EmptyDescription>
              Adicione um serviço para usar outros modelos nas pipelines.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Table className="min-w-3xl table-fixed text-[13px]">
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="h-9 pl-4 text-xs">Conexão</TableHead>
              <TableHead className="h-9 w-52 text-xs">Serviço</TableHead>
              <TableHead className="h-9 w-72 text-xs">Situação</TableHead>
              <TableHead className="h-9 w-32 pr-4 text-right text-xs">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {connections.map((connection) => (
              <ConnectionRow
                key={connection.id}
                connection={connection}
                testing={inTest.has(connection.id)}
                usedBy={usage[connection.id] ?? []}
                onTask={onTask}
              />
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  )
}

interface ConnectionRowProps {
  connection: Connection
  testing: boolean
  /** Published pipelines that need it. */
  usedBy: readonly string[]
  onTask: (task: ConnectionTask) => void
}

function ConnectionRow({ connection, testing, usedBy, onTask }: ConnectionRowProps) {
  const { name, endpoint, location, checkedAt, models, voices } = connection
  const status = connectionStatus(connection)
  const test = useTestConnection()
  const tested = checkedAt && [
    `Testada em ${testedAtFormatter.format(new Date(checkedAt))}`,
    ...(models.length > 0
      ? [`${models.length} ${models.length === 1 ? 'modelo' : 'modelos'}`]
      : []),
    ...(voices?.length ? [`${voices.length} ${voices.length === 1 ? 'voz' : 'vozes'}`] : []),
  ]

  return (
    <TableRow>
      <TableCell className="whitespace-normal py-2.5 pl-4 align-top">
        <p className="wrap-anywhere font-medium">{name}</p>
        <p className="wrap-anywhere text-muted-foreground text-xs">{endpoint}</p>
      </TableCell>
      <TableCell className="whitespace-normal py-2.5 align-top">
        <p>{serviceName(connection)}</p>
        <p className="text-muted-foreground text-xs">
          {stagesFound(connection)
            .map((stage) => STAGE_LABELS[stage])
            .join(' · ')}
        </p>
        <p
          className={cn(
            'text-xs',
            location === 'external' ? 'text-warning-ink' : 'text-muted-foreground'
          )}
        >
          {location === 'external' ? 'Fora da instalação' : 'Na instalação'}
        </p>
      </TableCell>
      <TableCell className="whitespace-normal py-2.5 align-top" aria-live="polite">
        <Badge variant={status.variant} className="rounded-full">
          {status.label}
        </Badge>
        {status.detail && <p className="mt-1 text-xs">{status.detail}</p>}
        {tested && (
          <p className="mt-1 text-muted-foreground text-xs tabular-nums">{tested.join(' · ')}</p>
        )}
      </TableCell>
      <TableCell className="py-2 pr-4 align-top">
        <div className="flex items-center justify-end gap-1">
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={testing}
            aria-label={`${testing ? 'Testando' : 'Testar'}: ${name}`}
            onClick={() => test.mutate(connection.id)}
            className="grid"
          >
            <span className={cn('col-start-1 row-start-1', testing && 'invisible')}>Testar</span>
            <span className={cn('col-start-1 row-start-1', !testing && 'invisible')}>
              Testando…
            </span>
          </Button>
          {connection.source === 'managed' && (
            <ConnectionMenu connection={connection} usedBy={usedBy} onTask={onTask} />
          )}
        </div>
      </TableCell>
    </TableRow>
  )
}

function ConnectionMenu({ connection, usedBy, onTask }: Omit<ConnectionRowProps, 'testing'>) {
  const { id, name, enabled, credential } = connection
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [confirming, setConfirming] = useState(false)
  const save = useSaveConnection()
  const setEnabled = (next: boolean) =>
    save.mutate(
      { kind: 'update', id, input: { enabled: next } },
      {
        onSuccess: () => toast.success(next ? 'Conexão ativada.' : 'Conexão desativada.'),
        onError: (error) => toast.error(describeError(error)),
      }
    )

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={triggerRef}
            type="button"
            size="icon-sm"
            variant="ghost"
            className="text-muted-foreground"
            aria-label={`Mais ações: ${name}`}
          >
            <EllipsisVertical aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem onSelect={() => onTask({ kind: 'rename', connection })}>
            <Pencil aria-hidden="true" />
            Renomear
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onTask({ kind: 'address', connection })}>
            <Link2 aria-hidden="true" />
            Mudar endereço
          </DropdownMenuItem>
          {credential !== 'not_needed' && (
            <DropdownMenuItem onSelect={() => onTask({ kind: 'credential', connection })}>
              <KeyRound aria-hidden="true" />
              {credential === 'missing' ? 'Informar credencial' : 'Trocar credencial'}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          {enabled ? (
            <DropdownMenuItem
              variant="destructive"
              disabled={save.isPending}
              onSelect={() => setConfirming(true)}
            >
              <PowerOff aria-hidden="true" />
              Desativar
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem disabled={save.isPending} onSelect={() => setEnabled(true)}>
              <Power aria-hidden="true" />
              Ativar
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Outside the menu, whose content unmounts when it closes. */}
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            triggerRef.current?.focus()
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Desativar “{name}”?</AlertDialogTitle>
            <AlertDialogDescription className="wrap-anywhere">
              {usedBy.length > 0
                ? `${usedBy.length === 1 ? 'Uma pipeline publicada deixa' : `${usedBy.length} pipelines publicadas deixam`} de funcionar: ${listFormatter.format(usedBy)}. `
                : 'Nenhuma pipeline publicada a usa. '}
              O MoniBot não entrará em sessões que dependem dela. Quem já está em uma chamada
              continua até o fim. Você pode ativá-la de novo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => setEnabled(false)}>
              Desativar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
