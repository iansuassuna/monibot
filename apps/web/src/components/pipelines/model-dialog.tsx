'use client'

import { type Connection, isOpenRouter } from '@monibot/types'
import { useMemo } from 'react'
import { ChoiceDialog, type ChoiceWords } from '@/components/domain/choice-dialog'
import { useModelProviders } from '@/hooks/queries/connections'
import {
  type ModelChoice,
  modelChoices,
  modelFacts,
  modelHint,
  providersFact,
} from '@/lib/model-options'
import type { ChosenStage } from '@/lib/pipeline-editor'
import { ChoiceDetails, Fact } from './choice-details'

const TITLES: Record<ChosenStage, string> = {
  stt: 'Escolher modelo de transcrição',
  llm: 'Escolher modelo LLM',
  tts: 'Escolher modelo de voz',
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
  return (
    <ChoiceDetails
      id={id}
      name={option?.details?.name ?? undefined}
      facts={option ? modelFacts(option, adapterId) : []}
      note={
        option
          ? 'Sem detalhes deste modelo. Testar a conexão de novo, em Conexões, pode trazê-los.'
          : 'A conexão não listou este modelo. Dá para usá-lo mesmo assim, se o nome estiver certo.'
      }
    >
      {connection && option?.stage === 'llm' && isOpenRouter(connection.endpoint) && (
        <ProvidersFact revisionId={connection.revisionId} model={id} />
      )}
    </ChoiceDetails>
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
