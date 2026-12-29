'use client'

import { type Connection, isOpenRouter } from '@monibot/types'
import { X } from 'lucide-react'
import { type Ref, useMemo, useRef, useState } from 'react'
import { ChoiceListbox, type ChoiceListboxHandle } from '@/components/domain/choice-listbox'
import { ChoiceSearch } from '@/components/domain/choice-search'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { useModelProviders } from '@/hooks/queries/connections'
import {
  findModels,
  type ModelChoice,
  type ModelFact,
  modelChoices,
  modelFacts,
  modelHint,
  providersFact,
} from '@/lib/model-options'
import type { ChosenStage } from '@/lib/pipeline-editor'
import { cn } from '@/lib/utils'

const TITLES: Record<ChosenStage, string> = {
  stt: 'Escolher modelo de transcrição',
  llm: 'Escolher modelo LLM',
  tts: 'Escolher modelo de voz',
}

const FACT_TONES: Record<ModelFact['tone'], string> = {
  normal: 'font-medium',
  warning: 'font-medium text-warning-ink',
  unknown: 'text-muted-foreground',
}

function Fact({ label, value, tone }: ModelFact) {
  return (
    <div className="contents">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn('wrap-anywhere text-right', FACT_TONES[tone])}>{value}</dd>
    </div>
  )
}

function ProvidersFact({ revisionId, model }: { revisionId: string; model: string }) {
  const { data, isPending } = useModelProviders({ revisionId, model })
  if (isPending) return <Fact label="Quem roda" value="Consultando…" tone="unknown" />
  return <Fact {...providersFact(data)} />
}

function ModelDetails({
  choice,
  adapterId,
  connection,
}: {
  choice: ModelChoice
  adapterId: string
  connection: Connection | undefined
}) {
  const { id, option } = choice
  const facts = option ? modelFacts(option, adapterId) : []
  const name = option?.details?.name
  return (
    <>
      <h3 className="wrap-anywhere font-semibold text-[15px] leading-5 tracking-tight">
        {name ?? id}
      </h3>
      {name && <p className="wrap-anywhere mt-0.5 text-muted-foreground text-xs">{id}</p>}
      {facts.length > 0 ? (
        <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2 text-[13px] leading-[18px]">
          {facts.map((known) => (
            <Fact key={known.label} {...known} />
          ))}
          {connection && option?.stage === 'llm' && isOpenRouter(connection.endpoint) && (
            <ProvidersFact revisionId={connection.revisionId} model={id} />
          )}
        </dl>
      ) : (
        <p className="mt-3 text-muted-foreground text-xs leading-4">
          {option
            ? 'Sem detalhes deste modelo. Testar a conexão de novo, em Conexões, pode trazê-los.'
            : 'A conexão não listou este modelo. Dá para usá-lo mesmo assim, se o nome estiver certo.'}
        </p>
      )}
    </>
  )
}

interface ModelDialogProps {
  stage: ChosenStage
  connection: Connection | undefined
  /** The model of the pipeline now, which may be outside the list. */
  inUse: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onUse: (model: string) => void
}

/** Choosing a model by comparing them. Nothing changes in the pipeline until it is confirmed. */
export function ModelDialog({ open, onOpenChange, ...choice }: ModelDialogProps) {
  const searchRef = useRef<HTMLInputElement>(null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          searchRef.current?.focus()
        }}
        className="flex max-h-[calc(100dvh-1.5rem)] max-w-[calc(100%-1.5rem)] flex-col gap-0 p-0 shadow-xl sm:max-w-196"
      >
        <ModelChooser {...choice} searchRef={searchRef} />
      </DialogContent>
    </Dialog>
  )
}

function ModelChooser({
  stage,
  connection,
  inUse,
  onUse,
  searchRef,
}: Omit<ModelDialogProps, 'open' | 'onOpenChange'> & { searchRef: Ref<HTMLInputElement> }) {
  const listRef = useRef<ChoiceListboxHandle>(null)
  const [search, setSearch] = useState('')
  const [chosenId, setChosenId] = useState<string | undefined>(inUse)
  const adapterId = connection?.adapterId ?? ''
  // Hundreds of models, and the arrows render again at every key.
  const choices = useMemo(() => modelChoices(connection, stage), [connection, stage])
  const { listed, unlisted } = useMemo(
    () => findModels(choices, search, inUse),
    [choices, search, inUse]
  )
  const shown = unlisted ? [...listed, unlisted] : listed
  const chosen = shown.find(({ id }) => id === chosenId) ?? (search.trim() ? shown[0] : undefined)

  return (
    <>
      <header className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-5">
        <div className="min-w-0">
          <DialogTitle className="font-semibold text-lg leading-6 tracking-tight">
            {TITLES[stage]}
          </DialogTitle>
          <DialogDescription className="mt-0.5 text-muted-foreground text-xs">
            {connection ? `O que a conexão “${connection.name}” oferece.` : 'Conexão desconhecida.'}
          </DialogDescription>
        </div>
        <DialogClose asChild>
          <Button type="button" variant="ghost" size="icon-sm">
            <X aria-hidden="true" />
            <span className="sr-only">Fechar sem mudar o modelo</span>
          </Button>
        </DialogClose>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-4 [scrollbar-width:thin] sm:px-6">
        <div className="grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-lg border sm:h-96 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex h-64 min-h-0 flex-col border-b sm:h-auto sm:border-r sm:border-b-0">
            <div className="px-2 pt-2 pb-1">
              <ChoiceSearch
                ref={searchRef}
                label="Buscar modelo pelo nome"
                placeholder="Buscar modelo"
                value={search}
                onChange={(value) => {
                  setSearch(value)
                  // Enter must never use a model chosen before and now out of sight.
                  setChosenId(value.trim() ? undefined : inUse)
                }}
                onEnter={() => chosen && onUse(chosen.id)}
                listRef={listRef}
              />
              <p role="status" className="px-1 pt-1.5 text-muted-foreground text-xs tabular-nums">
                {choices.length === 0
                  ? 'A conexão não listou modelos. Digite o nome de um.'
                  : search.trim()
                    ? `${listed.length} de ${choices.length}`
                    : `${choices.length} ${choices.length === 1 ? 'modelo' : 'modelos'}`}
              </p>
            </div>
            <ChoiceListbox
              ref={listRef}
              label="Modelos"
              groups={[
                { entries: listed },
                { label: 'Fora da lista', entries: unlisted ? [unlisted] : [] },
              ]}
              nameOf={({ name }) => name}
              detailOf={(choice) => modelHint(choice, adapterId)}
              selectedId={chosen?.id}
              onSelect={({ id }) => setChosenId(id)}
              onConfirm={({ id }) => onUse(id)}
              className="min-h-0 flex-1"
            />
          </div>
          <section
            aria-label="Detalhes do modelo"
            className="min-h-52 bg-accent/25 p-3 sm:min-h-0 sm:overflow-y-auto sm:px-4.5 sm:py-4"
          >
            {chosen ? (
              <ModelDetails choice={chosen} adapterId={adapterId} connection={connection} />
            ) : (
              <p className="text-muted-foreground text-xs">
                Escolha um modelo para ver os detalhes.
              </p>
            )}
          </section>
        </div>
      </div>

      <footer className="mx-4 flex justify-end gap-2.5 border-t py-3 sm:mx-6 sm:pb-4">
        <DialogClose asChild>
          <Button type="button" variant="outline" className="px-3 text-[13px]">
            Cancelar
          </Button>
        </DialogClose>
        <Button
          type="button"
          disabled={!chosen}
          onClick={() => chosen && onUse(chosen.id)}
          className="px-3 text-[13px]"
        >
          Usar modelo
        </Button>
      </footer>
    </>
  )
}
