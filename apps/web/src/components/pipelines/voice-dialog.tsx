import type { Connection } from '@monibot/types'
import { useMemo } from 'react'
import { ChoiceDialog, type ChoiceWords } from '@/components/domain/choice-dialog'
import { voiceChoices, voiceFacts, voiceHint } from '@/lib/voice-options'
import { ChoiceDetails } from './choice-details'

const WORDS: ChoiceWords = {
  list: 'Vozes',
  searchLabel: 'Buscar voz pelo nome',
  searchPlaceholder: 'Buscar voz',
  detailsLabel: 'Detalhes da voz',
  count: (total) =>
    total === 0
      ? 'A conexão não listou vozes. Digite o código de uma.'
      : `${total} ${total === 1 ? 'voz' : 'vozes'}`,
  noneChosen: 'Escolha uma voz para ver os detalhes.',
  close: 'Fechar sem mudar a voz',
  use: 'Usar voz',
}

interface VoiceDialogProps {
  connection: Connection | undefined
  model: string
  /** The voice of the pipeline now, which may be outside the list. */
  inUse: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onUse: (voice: string) => void
}

export function VoiceDialog({ connection, model, ...dialog }: VoiceDialogProps) {
  const choices = useMemo(() => voiceChoices(connection, model), [connection, model])
  return (
    <ChoiceDialog
      title="Escolher voz"
      description={
        connection ? `As vozes da conexão “${connection.name}”.` : 'Conexão desconhecida.'
      }
      words={WORDS}
      choices={choices}
      hintOf={voiceHint}
      renderDetails={({ id, option }) => (
        <ChoiceDetails
          id={id}
          name={option?.name}
          description={option?.description}
          facts={option ? voiceFacts(option) : []}
          note={
            option
              ? 'O serviço só informa o nome desta voz.'
              : 'A conexão não listou esta voz. Dá para usá-la mesmo assim, se o código estiver certo.'
          }
        />
      )}
      {...dialog}
    />
  )
}
