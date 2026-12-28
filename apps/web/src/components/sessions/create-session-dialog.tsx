'use client'

import { createTutoringSessionSchema } from '@monibot/types'
import { Plus, XIcon } from 'lucide-react'
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import { Label } from '@/components/ui/label'
import { usePipelines } from '@/hooks/queries/pipelines'
import { useCreateSession } from '@/hooks/queries/sessions'
import { usePageShortcut } from '@/hooks/use-page-shortcut'
import { describeError } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { useSessionDraftStore } from '@/stores/session-draft-store'
import { matchesFilters, useSessionFiltersStore } from '@/stores/session-filters-store'
import { ConditionPicker } from './condition-picker'
import { PipelinePicker, pipelineProblem } from './pipeline-picker'

interface CreateSessionProps {
  /** Page title, on the same line as the button that opens the dialog. */
  children: ReactNode
}

/** Closed without "Cancelar", the dialog keeps what was filled in until the page is reloaded. */
export function CreateSession({ children }: CreateSessionProps) {
  const [open, setOpen] = useState(() => useSessionDraftStore.getState().isManagingPipelines)
  const [creating, setCreating] = useState(false)

  usePageShortcut('n', () => setOpen(true))

  return (
    <Dialog open={open} onOpenChange={(next) => !creating && setOpen(next)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">{children}</div>
        <DialogTrigger asChild>
          <Button type="button" size="sm">
            <Plus aria-hidden="true" />
            Nova sessão
            <Kbd className="bg-primary-foreground/15 text-primary-foreground">N</Kbd>
          </Button>
        </DialogTrigger>
      </div>
      <CreateSessionContent onCreatingChange={setCreating} onClose={() => setOpen(false)} />
    </Dialog>
  )
}

interface CreateSessionContentProps {
  onCreatingChange: (creating: boolean) => void
  onClose: () => void
}

function CreateSessionContent({ onCreatingChange, onClose }: CreateSessionContentProps) {
  const titleRef = useRef<HTMLInputElement>(null)
  const manageRef = useRef<HTMLAnchorElement>(null)
  return (
    <DialogContent
      showCloseButton={false}
      onOpenAutoFocus={(event) => {
        event.preventDefault()
        const { isManagingPipelines, setManagingPipelines } = useSessionDraftStore.getState()
        if (isManagingPipelines) manageRef.current?.focus()
        else titleRef.current?.focus()
        setManagingPipelines(false)
      }}
      className="flex max-h-[calc(100dvh-1.5rem)] max-w-[calc(100%-1.5rem)] flex-col gap-0 p-0 shadow-xl sm:max-w-196"
    >
      <CreateSessionForm
        titleRef={titleRef}
        manageRef={manageRef}
        onCreatingChange={onCreatingChange}
        onClose={onClose}
      />
    </DialogContent>
  )
}

const { title: titleSchema } = createTutoringSessionSchema.shape

function titleProblem(title: string): string | undefined {
  const issue = titleSchema.safeParse(title).error?.issues[0]
  if (!issue) return undefined
  return issue.code === 'too_big'
    ? `Use no máximo ${issue.maximum} caracteres. O título tem ${title.trim().length}.`
    : 'Informe um título.'
}

interface CreateSessionFormProps extends CreateSessionContentProps {
  titleRef: React.RefObject<HTMLInputElement | null>
  manageRef: React.RefObject<HTMLAnchorElement | null>
}

/** Mounted while the dialog is open, so each opening asks the server for the catalog again. */
function CreateSessionForm({
  titleRef,
  manageRef,
  onCreatingChange,
  onClose,
}: CreateSessionFormProps) {
  const { title, condition, pipeline, pipelineSearch, edit, requestIdFor, discard } =
    useSessionDraftStore()
  const pipelines = usePipelines()
  const createSession = useCreateSession()
  const [submitted, setSubmitted] = useState(false)
  const conditionRef = useRef<HTMLFieldSetElement>(null)
  const pipelineRef = useRef<HTMLDivElement>(null)
  const creatingRef = useRef(false)

  const serverDefault = pipelines.data?.find(
    ({ isDefault, availability }) => isDefault && availability === 'available'
  )
  const selected = pipeline ?? serverDefault
  // Pinned once shown: a later answer with another default must not change what is on screen.
  useEffect(() => {
    if (!pipeline && serverDefault) edit({ pipeline: serverDefault })
  }, [pipeline, serverDefault, edit])

  const creating = createSession.isPending
  const titleError = titleProblem(title)
  const problem = pipelineProblem(selected, pipelines.data, pipelineSearch)

  const create = (event: FormEvent) => {
    event.preventDefault()
    // Not `isPending`, which a second Enter in the same frame would still read as false.
    if (creatingRef.current) return
    setSubmitted(true)
    if (titleError) return titleRef.current?.focus()
    if (!condition) return conditionRef.current?.querySelector('button')?.focus()
    if (problem || !selected) {
      return pipelineRef.current?.querySelector<HTMLElement>('input, [role="listbox"]')?.focus()
    }
    const input = { title: title.trim(), ...condition, pipelineVersionId: selected.id }
    creatingRef.current = true
    onCreatingChange(true)
    createSession.mutate(
      { ...input, requestId: requestIdFor(input) },
      {
        onSuccess: (session) => {
          discard()
          onClose()
          const filters = useSessionFiltersStore.getState()
          if (matchesFilters(session, filters) && filters.page === 1) {
            toast.success('Sessão criada.')
            return
          }
          toast.success('Sessão criada.', {
            description: 'Ela não aparece com os filtros atuais.',
            action: { label: 'Limpar filtros', onClick: filters.clear },
          })
        },
        // The catalog may be why it failed.
        onError: () => pipelines.refetch(),
        onSettled: () => {
          creatingRef.current = false
          onCreatingChange(false)
        },
      }
    )
  }

  return (
    <form noValidate onSubmit={create} className="flex min-h-0 flex-col">
      <header className="flex items-center justify-between gap-3 px-4 pt-4 pb-1 sm:px-6 sm:pt-5">
        <DialogTitle className="font-semibold text-lg leading-6 tracking-tight">
          Nova sessão
        </DialogTitle>
        <DialogDescription className="sr-only">
          Informe o título, a condição experimental e a pipeline da sessão.
        </DialogDescription>
        <DialogClose asChild>
          <Button type="button" variant="ghost" size="icon-sm" disabled={creating}>
            <XIcon aria-hidden="true" />
            <span className="sr-only">Fechar e manter o rascunho</span>
          </Button>
        </DialogClose>
      </header>

      <div className="flex min-h-0 flex-1 scroll-py-4 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pt-3 pb-2 [scrollbar-width:thin] sm:px-6">
        {createSession.error && (
          <Alert variant="destructive">
            {describeError(createSession.error)} O que você preencheu foi mantido.
          </Alert>
        )}

        <div className="flex flex-col gap-2">
          <Label htmlFor="session-title" className="text-[13px]">
            Título da sessão
          </Label>
          <Input
            ref={titleRef}
            id="session-title"
            value={title}
            disabled={creating}
            autoComplete="off"
            placeholder="Ex. Monitoria sobre laços de repetição"
            aria-invalid={submitted && Boolean(titleError)}
            aria-describedby={submitted && titleError ? 'session-title-error' : undefined}
            onChange={(event) => edit({ title: event.target.value })}
          />
          {submitted && titleError && (
            <p id="session-title-error" role="alert" className="text-destructive text-xs">
              {titleError}
            </p>
          )}
        </div>

        <fieldset ref={conditionRef} className="flex flex-col gap-2">
          <span id="condition-label" className="font-medium text-[13px] leading-none">
            Condição experimental
          </span>
          <ConditionPicker
            value={condition}
            onChange={(next) => edit({ condition: next })}
            disabled={creating}
            labelledBy="condition-label"
            describedBy="condition-hint"
            invalid={submitted && !condition}
          />
          <p
            id="condition-hint"
            className={cn(
              'text-xs',
              submitted && !condition ? 'text-destructive' : 'text-muted-foreground'
            )}
          >
            {submitted && !condition && 'Escolha uma condição. '}A condição não poderá ser alterada
            após a criação.
          </p>
        </fieldset>

        <div ref={pipelineRef}>
          <PipelinePicker
            pipelines={pipelines}
            selected={selected}
            problem={problem}
            showProblem={submitted && Boolean(problem)}
            disabled={creating}
            manageRef={manageRef}
          />
        </div>
      </div>

      <footer className="mx-4 flex justify-end gap-2.5 border-t py-3 sm:mx-6 sm:pb-4">
        <DialogClose asChild>
          <Button
            type="button"
            variant="outline"
            disabled={creating}
            onClick={discard}
            className="px-3 text-[13px]"
          >
            Cancelar
          </Button>
        </DialogClose>
        <Button type="submit" disabled={creating} className="grid px-3 text-[13px]">
          {/* The longer label holds the width in both states. */}
          <span className={cn('col-start-1 row-start-1', creating && 'invisible')}>
            Criar sessão
          </span>
          <span className={cn('col-start-1 row-start-1', !creating && 'invisible')}>Criando…</span>
        </Button>
      </footer>
    </form>
  )
}
