'use client'

import { type Connection, isOpenRouter } from '@monibot/types'
import { useMemo } from 'react'
import { ChoiceDialog, type ChoiceWords } from '@/components/domain/choice-dialog'
import { useModelProviders } from '@/hooks/queries/connections'
import {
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

const WORDS: ChoiceWords = {
  list: 'Modelos',
  searchLabel: 'Buscar modelo pelo nome',
  searchPlaceholder: 'Buscar modelo',
  detailsLabel: 'Detalhes do modelo',
  count: (total) =>
    total === 0
      ? 'A conexão não listou modelos. Digite o nome de um.'
      : `${total} ${total === 1 ? 'modelo' : 'modelos'}`,
  noneChosen: 'Escolha um modelo para ver os detalhes.',
  close: 'Fechar sem mudar o modelo',
  use: 'Usar modelo',
}

export function ModelDialog({ stage, connection, ...dialog }: ModelDialogProps) {
  const adapterId = connection?.adapterId ?? ''
  const choices = useMemo(() => modelChoices(connection, stage), [connection, stage])
  return (
    <ChoiceDialog
      title={TITLES[stage]}
      description={
        connection ? `O que a conexão “${connection.name}” oferece.` : 'Conexão desconhecida.'
      }
      words={WORDS}
      choices={choices}
      hintOf={(choice) => modelHint(choice, adapterId)}
      renderDetails={(choice) => (
        <ModelDetails choice={choice} adapterId={adapterId} connection={connection} />
      )}
      {...dialog}
    />
  )
}
