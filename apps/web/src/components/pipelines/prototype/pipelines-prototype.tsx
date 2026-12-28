'use client'

import type { PipelineConfig } from '@monibot/types'
import { Copy, FlaskConical, Pencil, Plus, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { ChangingValue } from '@/components/domain/changing-value'
import {
  PipelineListbox,
  type PipelineListboxHandle,
} from '@/components/pipelines/pipeline-listbox'
import { PipelineSearch } from '@/components/pipelines/pipeline-search'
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
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Kbd } from '@/components/ui/kbd'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { usePipelines } from '@/hooks/queries/pipelines'
import { usePageShortcut } from '@/hooks/use-page-shortcut'
import { describeError } from '@/lib/errors'
import { filterPipelines, type PipelineEntry, UNAVAILABLE_REASONS } from '@/lib/pipelines'
import { cn } from '@/lib/utils'
import { useSessionDraftStore } from '@/stores/session-draft-store'
import { type DemoPipeline, useDemoPipelinesStore } from './demo-pipelines'
import { PipelineEditor } from './pipeline-editor'
import { PipelinePath } from './pipeline-path'

/** The prototype only knows the configurations of the installation. */
type PrototypeEntry = PipelineEntry & { config: PipelineConfig }

const toEntry = ({ id, versions: [current] }: DemoPipeline): PrototypeEntry => ({
  id,
  services: {},
  ...current,
})

/** `new` starts from a copy: `base` has the configuration and, when duplicating, a name. */
type Editing = { kind: 'edit' } | { kind: 'new'; base: { name: string; config: PipelineConfig } }

/** Dismissed when an editor opens, because it would cover the button that saves. */
const SAVED_TOAST = 'pipeline-saved'

/**
 * Prototype of the page that will manage pipelines. The server's own ones come from the API and
 * are read-only; everything that can be changed here is made up and lives in this tab.
 */
export function PipelinesPrototype() {
  const server = usePipelines()
  const { pipelines, create, saveVersion, remove, restore } = useDemoPipelinesStore()
  const isDraftOpen = useSessionDraftStore((state) => state.isManagingPipelines)
  const listRef = useRef<PipelineListboxHandle>(null)
  const [search, setSearch] = useState('')
  const [requestedId, setRequestedId] = useState<string>()
  const [requestedVersion, setRequestedVersion] = useState<number>()
  const [editing, setEditing] = useState<Editing>()
  /** Counts the times an editor opened, so that a new one never keeps the fields of the last. */
  const [editorKey, setEditorKey] = useState(0)
  const [dirty, setDirty] = useState(false)
  /** What to do once the researcher agrees to lose the changes. */
  const [afterDiscard, setAfterDiscard] = useState<() => void>()
  const [confirmingRemoval, setConfirmingRemoval] = useState(false)

  const demoEntries = pipelines.map(toEntry)
  const serverEntries = (server.data ?? []).flatMap(({ config, ...entry }) =>
    'schemaVersion' in config ? [] : [{ ...entry, config }]
  )
  const entries: PrototypeEntry[] = [...serverEntries, ...demoEntries]
  const selected = entries.find(({ id }) => id === requestedId) ?? entries[0]
  const demo = pipelines.find(({ id }) => id === selected?.id)
  const serverVersion = serverEntries.find(({ id }) => id === selected?.id)
  const shown = demo?.versions.find(({ version }) => version === requestedVersion) ?? selected
  const isOlder = Boolean(demo && shown && shown.version !== demo.versions[0].version)
  const groups = [
    { label: 'Desta instalação', entries: filterPipelines<PrototypeEntry>(serverEntries, search) },
    { label: 'De demonstração', entries: filterPipelines(demoEntries, search) },
  ]
  const found = groups.reduce((total, group) => total + group.entries.length, 0)

  /** Runs `action` at once, or after asking when there are changes to lose. */
  const leaveEditor = (action: () => void) => {
    const leave = () => {
      setEditing(undefined)
      setDirty(false)
      action()
    }
    if (editing && dirty) setAfterDiscard(() => leave)
    else leave()
  }
  const select = (id: string) => {
    setRequestedId(id)
    setRequestedVersion(undefined)
  }
  const startEditing = (next: Editing) => {
    toast.dismiss(SAVED_TOAST)
    setEditing(next)
    setEditorKey(editorKey + 1)
  }
  const startNew = (name: string) =>
    leaveEditor(() => {
      if (shown) startEditing({ kind: 'new', base: { name, config: shown.config } })
    })
  const finish = (id: string, message: string) => {
    setEditing(undefined)
    setDirty(false)
    setSearch('')
    select(id)
    toast.success(message, { id: SAVED_TOAST, description: 'Só nesta aba: é uma demonstração.' })
  }

  usePageShortcut('n', () => startNew(''))

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-semibold text-2xl tracking-tight">Pipelines</h1>
          <p className="text-muted-foreground text-sm">
            Os modelos por onde passa cada pergunta, da fala do aluno à voz do MoniBot.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isDraftOpen && (
            <Button asChild size="sm" variant="outline">
              <Link href="/dashboard/sessions">Voltar à nova sessão</Link>
            </Button>
          )}
          <Button type="button" size="sm" disabled={!shown} onClick={() => startNew('')}>
            <Plus aria-hidden="true" />
            Nova pipeline
            <Kbd className="bg-primary-foreground/15 text-primary-foreground">N</Kbd>
          </Button>
        </div>
      </div>

      <p className="-mt-2 flex items-start gap-2 rounded-lg border border-dashed px-3 py-2 text-sm">
        <FlaskConical aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span>
          Protótipo: criar, editar e excluir só muda esta aba. As pipelines de demonstração não
          aparecem em Nova sessão.
        </span>
      </p>

      <Card className="gap-0 overflow-visible py-0 lg:grid lg:grid-cols-[20rem_minmax(0,1fr)]">
        <div className="flex flex-col border-b lg:border-r lg:border-b-0">
          <div className="px-2 pt-2 pb-1">
            <PipelineSearch value={search} onChange={setSearch} listRef={listRef} />
          </div>
          {server.isPending ? (
            <Skeleton className="m-2 h-11" />
          ) : (
            server.error && (
              <p role="alert" className="px-3 pt-3 text-destructive text-xs">
                Não foi possível carregar as pipelines desta instalação.{' '}
                {describeError(server.error)}
              </p>
            )
          )}
          {found > 0 ? (
            <PipelineListbox
              ref={listRef}
              label="Pipelines"
              groups={groups}
              selectedId={selected?.id}
              onSelect={({ id }) => leaveEditor(() => select(id))}
              className="max-h-64 lg:max-h-[calc(100dvh-20rem)] lg:min-h-96"
            />
          ) : (
            <div className="flex flex-col items-start gap-2 p-3 text-muted-foreground text-xs">
              <p>Nenhuma pipeline com “{search.trim()}”.</p>
              <Button type="button" size="sm" variant="outline" onClick={() => setSearch('')}>
                Limpar busca
              </Button>
            </div>
          )}
        </div>

        <section
          aria-label="Pipeline escolhida"
          className={cn(
            'flex min-w-0 flex-col rounded-b-xl lg:rounded-r-xl lg:rounded-bl-none',
            // The fields need the card's white behind them to stand out.
            !editing && 'bg-accent/25'
          )}
        >
          {editing && shown ? (
            <PipelineEditor
              key={editorKey}
              initial={editing.kind === 'edit' ? shown : editing.base}
              version={editing.kind === 'edit' ? shown.version : undefined}
              onDirtyChange={setDirty}
              onCancel={() => leaveEditor(() => undefined)}
              onSave={(name, config) => {
                if (editing.kind === 'new') {
                  finish(create(name, config), 'Pipeline criada.')
                  return
                }
                if (!demo) return
                saveVersion(demo.id, name, config)
                finish(demo.id, `Versão ${shown.version + 1} salva.`)
              }}
            />
          ) : (
            shown && (
              <div className="flex flex-col gap-5 px-4.5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 basis-60">
                    <h2 className="font-semibold text-lg leading-6 tracking-tight">
                      <ChangingValue value={shown.name} className="wrap-anywhere" />
                    </h2>
                    <p className="mt-0.5 text-muted-foreground text-xs">
                      {serverVersion
                        ? `Versão ${shown.version}, definida pela configuração do servidor. ${
                            serverVersion.availability === 'available'
                              ? 'Pronta para novas sessões.'
                              : UNAVAILABLE_REASONS[serverVersion.availability]
                          }`
                        : isOlder
                          ? 'Versão anterior, guardada como estava.'
                          : `Versão ${shown.version}, a atual.`}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {demo && demo.versions.length > 1 && (
                      <Select
                        value={String(shown.version)}
                        onValueChange={(value) => setRequestedVersion(Number(value))}
                      >
                        <SelectTrigger
                          size="sm"
                          aria-label="Versão mostrada"
                          className="max-sm:w-full"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent position="popper">
                          {demo.versions.map(({ version }, index) => (
                            <SelectItem key={version} value={String(version)}>
                              v{version}
                              {index === 0 && ' (atual)'}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => startNew(`Cópia de ${shown.name}`)}
                    >
                      <Copy aria-hidden="true" />
                      Duplicar
                    </Button>
                    {demo && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isOlder}
                          onClick={() => startEditing({ kind: 'edit' })}
                        >
                          <Pencil aria-hidden="true" />
                          Editar
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label={`Excluir: ${shown.name}`}
                          onClick={() => setConfirmingRemoval(true)}
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
                <PipelinePath config={shown.config} />
              </div>
            )
          )}
        </section>
      </Card>

      <AlertDialog
        open={afterDiscard !== undefined}
        onOpenChange={(open) => !open && setAfterDiscard(undefined)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Descartar as alterações?</AlertDialogTitle>
            <AlertDialogDescription>
              O que você mudou nesta pipeline ainda não foi salvo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar editando</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => afterDiscard?.()}>
              Descartar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmingRemoval} onOpenChange={setConfirmingRemoval}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir “{shown?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Ela sai da lista com todas as versões. É uma demonstração: nenhuma sessão a usa.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (!demo) return
                const index = entries.findIndex(({ id }) => id === demo.id)
                remove(demo.id)
                select((entries[index + 1] ?? entries[index - 1])?.id ?? '')
                toast.success('Pipeline excluída.', {
                  action: {
                    label: 'Desfazer',
                    onClick: () => restore(demo, pipelines.indexOf(demo)),
                  },
                })
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
