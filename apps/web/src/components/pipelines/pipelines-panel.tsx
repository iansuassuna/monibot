'use client'

import type { ManagedPipeline, PipelineConfigV2, PipelineIssue, PipelineTest } from '@monibot/types'
import {
  Archive,
  ArchiveRestore,
  Copy,
  FlaskConical,
  History,
  Pencil,
  Plus,
  Send,
  Star,
  StarOff,
} from 'lucide-react'
import Link from 'next/link'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { ChangingValue } from '@/components/domain/changing-value'
import type { ChoiceListboxHandle } from '@/components/domain/choice-listbox'
import { PipelineListbox, PipelineSearch } from '@/components/pipelines/pipeline-listbox'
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
import {
  useChangePipeline,
  useManagedPipelines,
  usePipelineCatalog,
  usePipelines,
  usePipelineVersions,
  useTestPipeline,
} from '@/hooks/queries/pipelines'
import { usePageShortcut } from '@/hooks/use-page-shortcut'
import { describeError } from '@/lib/errors'
import {
  ISSUE_MESSAGES,
  issueStage,
  STAGE_PROBLEM_MESSAGES,
  servicesOf,
  TEST_STAGE_LABELS,
} from '@/lib/pipeline-editor'
import {
  filterPipelines,
  type PipelineEntry,
  summarize,
  UNAVAILABLE_REASONS,
} from '@/lib/pipelines'
import { ApiError } from '@/lib/rpc'
import { cn } from '@/lib/utils'
import { useSessionDraftStore } from '@/stores/session-draft-store'
import { PipelineEditor } from './pipeline-editor'
import { PipelineMetrics } from './pipeline-metrics'
import { PipelinePath } from './pipeline-path'

type ListEntry = PipelineEntry & {
  config: PipelineConfigV2
  isDefault: boolean
  managed?: ManagedPipeline
}

interface Editing {
  /** Unset for a new pipeline. */
  id?: string
  /** The draft that was opened: saving over a newer one, of someone else, is refused. */
  draftRevision: number
  initial: { name: string; config: PipelineConfigV2 }
}

const DRAFT = 'draft'
/** Dismissed when an editor opens, because it would cover the button that saves. */
const SAVED_TOAST = 'pipeline-saved'
const dateFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

function stateOf(managed: ManagedPipeline | undefined): string | undefined {
  if (!managed || managed.archived) return undefined
  if (managed.published?.issues.some(({ severity }) => severity === 'error')) return 'Com problemas'
  if (!managed.published) return 'Rascunho'
  return managed.hasUnpublishedChanges ? 'Alterações não publicadas' : undefined
}

const noteOf = ({ isDefault, managed }: ListEntry): string | undefined =>
  [isDefault && 'Padrão', stateOf(managed)].filter(Boolean).join(' · ') || undefined

function Issues({ issues }: { issues: readonly PipelineIssue[] }) {
  if (issues.length === 0) return null
  return (
    <ul aria-label="O que conferir" className="flex flex-col gap-1 text-xs">
      {issues.map((issue) => (
        <li
          key={`${issue.path} ${issue.code}`}
          className={issue.severity === 'error' ? 'text-destructive' : 'text-warning-ink'}
        >
          <span className="font-medium">{issueStage(issue)}:</span> {ISSUE_MESSAGES[issue.code]}
        </li>
      ))}
    </ul>
  )
}

function TestResult({ stages }: PipelineTest) {
  const failed = stages.filter(({ problem }) => problem !== null)
  if (failed.length === 0) {
    return (
      <p className="text-success-ink text-xs">
        Todos os serviços responderam ao teste. Ele parte da API, não do MoniBot na chamada.
      </p>
    )
  }
  return (
    <ul aria-label="Falhas no teste" className="flex flex-col gap-1 text-destructive text-xs">
      {failed.map(
        ({ stage, problem }) =>
          problem && (
            <li key={stage}>
              <span className="font-medium">{TEST_STAGE_LABELS[stage]}:</span>{' '}
              {STAGE_PROBLEM_MESSAGES[problem]}
            </li>
          )
      )}
    </ul>
  )
}

/** The pipelines of the installation, read-only, and the ones researchers make. */
export function PipelinesPanel() {
  const managed = useManagedPipelines()
  const catalog = usePipelineCatalog()
  const offered = usePipelines()
  const change = useChangePipeline()
  const test = useTestPipeline()
  const isDraftOpen = useSessionDraftStore((state) => state.isManagingPipelines)
  const listRef = useRef<ChoiceListboxHandle>(null)
  const [search, setSearch] = useState('')
  const [requestedId, setRequestedId] = useState<string>()
  const [requestedVersion, setRequestedVersion] = useState(DRAFT)
  const [editing, setEditing] = useState<Editing>()
  /** Counts the times an editor opened, so that a new one never keeps the fields of the last. */
  const [editorKey, setEditorKey] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [saveProblem, setSaveProblem] = useState<string>()
  /** What to do once the researcher agrees to lose the changes. */
  const [afterDiscard, setAfterDiscard] = useState<() => void>()
  const [confirmingArchive, setConfirmingArchive] = useState(false)
  const [confirmingTest, setConfirmingTest] = useState(false)

  const services = catalog.data ? servicesOf(catalog.data) : {}
  const toEntry = (pipeline: ManagedPipeline): ListEntry => ({
    id: pipeline.id,
    name: pipeline.name,
    version: pipeline.published?.version ?? 1,
    config: pipeline.draft,
    services,
    isDefault: pipeline.isDefault,
    managed: pipeline,
  })
  const own = (managed.data ?? []).filter(({ archived }) => !archived).map(toEntry)
  const archived = (managed.data ?? []).filter((pipeline) => pipeline.archived).map(toEntry)
  const installation: ListEntry[] = (catalog.data?.templates ?? []).map(
    ({ versionId, name, config }) => {
      const current = offered.data?.find(({ id }) => id === versionId)
      return {
        id: versionId,
        name,
        version: current?.version ?? 1,
        config,
        services,
        isDefault: current?.isDefault ?? false,
      }
    }
  )
  const entries = [...own, ...installation, ...archived]
  /** What a new pipeline starts from: what new sessions already use. */
  const starting =
    own.find(({ isDefault }) => isDefault)?.managed?.published?.config ?? installation[0]?.config
  const selected = entries.find(({ id }) => id === requestedId) ?? entries[0]
  const pipeline = selected?.managed
  const versions = usePipelineVersions(pipeline?.published ? pipeline.id : undefined)
  const oldVersion = pipeline && versions.data?.find(({ id }) => id === requestedVersion)
  const shown = oldVersion ?? selected
  /** What sessions ran with: a draft was never in one. */
  const measured = oldVersion ?? (pipeline ? pipeline.published : selected)
  const groups = [
    { label: 'Criadas no MoniBot', entries: filterPipelines(own, search) },
    { label: 'Desta instalação', entries: filterPipelines(installation, search) },
    { label: 'Arquivadas', entries: filterPipelines(archived, search) },
  ]
  const found = groups.reduce((total, group) => total + group.entries.length, 0)
  const loadError = managed.error ?? catalog.error
  const isLoading = managed.isPending || catalog.isPending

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
    setRequestedVersion(DRAFT)
  }
  const startEditing = (next: Editing) => {
    toast.dismiss(SAVED_TOAST)
    setSaveProblem(undefined)
    setEditing(next)
    setEditorKey(editorKey + 1)
  }
  const startNew = (name: string, config: PipelineConfigV2 | undefined) => {
    if (change.isPending) return
    leaveEditor(() => {
      if (config) startEditing({ draftRevision: 0, initial: { name, config } })
    })
  }
  const run = async (
    action: () => Promise<ManagedPipeline>,
    message: (p: ManagedPipeline) => string
  ) => {
    try {
      const result = await action()
      select(result.id)
      toast.success(message(result), { id: SAVED_TOAST })
    } catch (error) {
      toast.error(
        error instanceof ApiError && error.code === 'CONFLICT'
          ? 'Outra pessoa mudou esta pipeline. Confira como ela está agora.'
          : describeError(error)
      )
    }
  }
  const publishedMessage = ({ published }: ManagedPipeline) =>
    `Versão ${published?.version} publicada. Novas sessões já podem usá-la.`
  const publish = ({ id, draftRevision }: ManagedPipeline) =>
    change.mutateAsync({ kind: 'publish', id, input: { draftRevision } })

  const save = async (name: string, config: PipelineConfigV2, isPublishing: boolean) => {
    if (!editing) return
    setSaveProblem(undefined)
    const { id, draftRevision } = editing
    let saved: ManagedPipeline
    try {
      saved = await change.mutateAsync(
        id
          ? { kind: 'draft', id, input: { name, config, draftRevision } }
          : { kind: 'create', input: { name, config } }
      )
    } catch (error) {
      setSaveProblem(
        error instanceof ApiError && error.code === 'CONFLICT'
          ? 'Outra pessoa salvou esta pipeline enquanto você editava. Cancele para ver como ela ficou.'
          : describeError(error)
      )
      return
    }
    setEditing(undefined)
    setDirty(false)
    setSearch('')
    select(saved.id)
    if (isPublishing) await run(() => publish(saved), publishedMessage)
    else toast.success('Rascunho salvo.', { id: SAVED_TOAST })
  }

  /** In a sentence, what new sessions get from what is on the screen. */
  const describeShown = (): string => {
    if (!selected || !shown) return ''
    const availability = offered.data?.find(
      ({ id }) => id === (pipeline ? pipeline.published?.id : selected.id)
    )?.availability
    const readiness =
      availability === undefined
        ? ''
        : availability !== 'available'
          ? ` ${UNAVAILABLE_REASONS[availability]}`
          : selected.isDefault
            ? ' É a padrão: já vem escolhida em Nova sessão.'
            : ' Pronta para novas sessões.'
    if (!pipeline) return `Versão ${selected.version}, definida pelo servidor.${readiness}`
    if (oldVersion) {
      const when = dateFormatter.format(new Date(oldVersion.createdAt))
      return `Versão ${oldVersion.version}, de ${when}. Não muda mais.`
    }
    if (pipeline.archived) return 'Arquivada: não aparece em Nova sessão.'
    if (!pipeline.published) return 'Rascunho. Publique para usá-la em novas sessões.'
    return pipeline.hasUnpublishedChanges
      ? `Rascunho com alterações. Novas sessões usam a versão ${pipeline.published.version}.`
      : `Versão ${pipeline.published.version}, publicada.${readiness}`
  }

  usePageShortcut('n', () => startNew('', starting))

  const issues = oldVersion || !pipeline ? [] : pipeline.draftIssues
  /** Of the draft on the screen: a result says nothing about a later one. */
  const isTested =
    !oldVersion &&
    test.variables?.id === pipeline?.id &&
    test.variables?.draftRevision === pipeline?.draftRevision
  const summary = selected && summarize({ config: selected.config, services })
  const externalHosts = summary
    ? [
        ...new Set(
          [summary.stt, summary.llm, summary.tts]
            .filter(({ isExternal }) => isExternal)
            .map(({ service }) => service)
        ),
      ]
    : []
  const isBlocked = issues.some(({ severity }) => severity === 'error')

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
          <Button
            type="button"
            size="sm"
            disabled={!starting || change.isPending}
            onClick={() => startNew('', starting)}
          >
            <Plus aria-hidden="true" />
            Nova pipeline
            <Kbd className="bg-primary-foreground/15 text-primary-foreground">N</Kbd>
          </Button>
        </div>
      </div>

      <Card className="gap-0 overflow-visible py-0 lg:grid lg:grid-cols-[20rem_minmax(0,1fr)]">
        <div className="flex flex-col border-b lg:border-r lg:border-b-0">
          <div className="px-2 pt-2 pb-1">
            <PipelineSearch value={search} onChange={setSearch} listRef={listRef} />
          </div>
          {loadError && (
            <div className="flex flex-col items-start gap-2 p-3 text-xs">
              <p role="alert" className="text-destructive">
                Não foi possível carregar as pipelines. {describeError(loadError)}
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={managed.isFetching || catalog.isFetching}
                onClick={() => {
                  managed.refetch()
                  catalog.refetch()
                }}
              >
                Tentar novamente
              </Button>
            </div>
          )}
          {isLoading && !loadError ? (
            <div role="status" className="flex flex-col gap-1 p-2">
              <span className="sr-only">Carregando as pipelines</span>
              <Skeleton className="h-13" />
              <Skeleton className="h-13" />
            </div>
          ) : found > 0 ? (
            <PipelineListbox
              ref={listRef}
              groups={groups}
              selectedId={editing && !editing.id ? undefined : selected?.id}
              onSelect={({ id }) => leaveEditor(() => select(id))}
              noteOf={noteOf}
              disabled={change.isPending}
              className="max-h-64 lg:max-h-[calc(100dvh-16rem)] lg:min-h-96"
            />
          ) : (
            entries.length > 0 && (
              <div className="flex flex-col items-start gap-2 p-3 text-muted-foreground text-xs">
                <p>Nenhuma pipeline com “{search.trim()}”.</p>
                <Button type="button" size="sm" variant="outline" onClick={() => setSearch('')}>
                  Limpar busca
                </Button>
              </div>
            )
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
          {editing && catalog.data ? (
            <PipelineEditor
              key={editorKey}
              initial={editing.initial}
              isNew={!editing.id}
              catalog={catalog.data}
              isSaving={change.isPending}
              problem={saveProblem}
              onDirtyChange={setDirty}
              onCancel={() => leaveEditor(() => undefined)}
              onSave={save}
            />
          ) : (
            shown &&
            selected && (
              <div className="flex flex-col gap-5 px-4.5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 basis-60">
                    <h2 className="font-semibold text-lg leading-6 tracking-tight">
                      <ChangingValue value={shown.name} className="wrap-anywhere" />
                    </h2>
                    <p className="mt-0.5 text-muted-foreground text-xs">{describeShown()}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {pipeline?.published && (
                      <Select
                        value={oldVersion ? requestedVersion : DRAFT}
                        onValueChange={setRequestedVersion}
                      >
                        <SelectTrigger
                          size="sm"
                          aria-label="Versão mostrada"
                          className="max-sm:w-full"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent position="popper">
                          <SelectItem value={DRAFT}>
                            {pipeline.hasUnpublishedChanges ? 'Rascunho' : 'Atual'}
                          </SelectItem>
                          {versions.data?.map(({ id, version }) => (
                            <SelectItem key={id} value={id}>
                              v{version}
                              {id === pipeline.published?.id && ' (publicada)'}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={change.isPending}
                      onClick={() =>
                        startNew(
                          `Cópia de ${shown.name}`.slice(0, 80),
                          oldVersion?.config ?? selected.config
                        )
                      }
                    >
                      <Copy aria-hidden="true" />
                      Duplicar
                    </Button>
                    {pipeline && !pipeline.archived && oldVersion && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={change.isPending}
                        onClick={() =>
                          run(
                            () =>
                              change.mutateAsync({
                                kind: 'restore',
                                id: pipeline.id,
                                input: {
                                  versionId: oldVersion.id,
                                  draftRevision: pipeline.draftRevision,
                                },
                              }),
                            () => `Versão ${oldVersion.version} copiada para o rascunho.`
                          )
                        }
                      >
                        <History aria-hidden="true" />
                        Usar no rascunho
                      </Button>
                    )}
                    {pipeline && !pipeline.archived && !oldVersion && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={change.isPending}
                          onClick={() =>
                            startEditing({
                              id: pipeline.id,
                              draftRevision: pipeline.draftRevision,
                              initial: { name: pipeline.name, config: pipeline.draft },
                            })
                          }
                        >
                          <Pencil aria-hidden="true" />
                          Editar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={change.isPending || test.isPending || isBlocked}
                          className="min-w-24"
                          onClick={() => setConfirmingTest(true)}
                        >
                          <FlaskConical aria-hidden="true" />
                          {test.isPending ? 'Testando…' : 'Testar'}
                        </Button>
                        {pipeline.hasUnpublishedChanges && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={change.isPending || isBlocked}
                            onClick={() => run(() => publish(pipeline), publishedMessage)}
                          >
                            <Send aria-hidden="true" />
                            Publicar
                          </Button>
                        )}
                        {pipeline.published && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={change.isPending}
                            onClick={() =>
                              run(
                                () =>
                                  change.mutateAsync({
                                    kind: 'default',
                                    id: pipeline.id,
                                    input: { isDefault: !pipeline.isDefault },
                                  }),
                                ({ isDefault }) =>
                                  isDefault
                                    ? 'Agora ela já vem escolhida em Nova sessão.'
                                    : 'Ela não é mais a padrão.'
                              )
                            }
                          >
                            {pipeline.isDefault ? (
                              <StarOff aria-hidden="true" />
                            ) : (
                              <Star aria-hidden="true" />
                            )}
                            {pipeline.isDefault ? 'Deixar de ser padrão' : 'Usar como padrão'}
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label={`Arquivar: ${pipeline.name}`}
                          title={
                            pipeline.isDefault
                              ? 'Para arquivar, escolha antes outra padrão'
                              : 'Arquivar'
                          }
                          disabled={change.isPending || pipeline.isDefault}
                          onClick={() => setConfirmingArchive(true)}
                        >
                          <Archive aria-hidden="true" />
                        </Button>
                      </>
                    )}
                    {pipeline?.archived && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={change.isPending}
                        onClick={() =>
                          run(
                            () =>
                              change.mutateAsync({
                                kind: 'archive',
                                id: pipeline.id,
                                input: { archived: false },
                              }),
                            () => 'Pipeline de volta à lista.'
                          )
                        }
                      >
                        <ArchiveRestore aria-hidden="true" />
                        Desarquivar
                      </Button>
                    )}
                  </div>
                </div>
                <Issues issues={issues} />
                <div role="status" className="empty:hidden">
                  {isTested && test.data && <TestResult {...test.data} />}
                  {isTested && test.error && (
                    <p className="text-destructive text-xs">{describeError(test.error)}</p>
                  )}
                </div>
                <PipelinePath
                  summary={summarize({ config: oldVersion?.config ?? selected.config, services })}
                />
                {measured && <PipelineMetrics versionId={measured.id} version={measured.version} />}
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

      <AlertDialog open={confirmingTest} onOpenChange={setConfirmingTest}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Testar “{pipeline?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              O MoniBot faz um pedido curto e fixo a cada serviço, sem dados de alunos nem do
              material, e não grava nada.
              {externalHosts.length > 0 &&
                ` Pode haver cobrança em ${new Intl.ListFormat('pt-BR').format(externalHosts)}.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                pipeline && test.mutate({ id: pipeline.id, draftRevision: pipeline.draftRevision })
              }
            >
              Testar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmingArchive} onOpenChange={setConfirmingArchive}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Arquivar “{pipeline?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Ela sai de Nova sessão. As sessões já criadas não mudam, as versões ficam guardadas e
              você pode desarquivar quando quiser.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                pipeline &&
                run(
                  () =>
                    change.mutateAsync({
                      kind: 'archive',
                      id: pipeline.id,
                      input: { archived: true },
                    }),
                  () => 'Pipeline arquivada.'
                )
              }
            >
              Arquivar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
