import type { SessionParticipant } from '@monibot/types'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'

const joinedAtFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
})

interface ParticipantsCellProps {
  sessionTitle: string
  participants: SessionParticipant[]
}

/** How many people joined a session's call; the count opens their names and entry times. */
export function ParticipantsCell({ sessionTitle, participants }: ParticipantsCellProps) {
  const count = participants.length
  if (count === 0) return <span className="text-muted-foreground">0</span>
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          className="-mr-2 font-mono tabular-nums underline decoration-dotted underline-offset-4"
          aria-label={`${count} ${count === 1 ? 'participante' : 'participantes'} em ${sessionTitle}`}
        >
          {count}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Quem entrou na chamada"
        className="max-h-[min(--spacing(80),var(--radix-popover-content-available-height))] overflow-y-auto"
      >
        <PopoverHeader>
          <PopoverTitle>Quem entrou na chamada</PopoverTitle>
        </PopoverHeader>
        <ul className="flex flex-col gap-1.5">
          {participants.map(({ userId, name, joinedAt }) => (
            <li key={`${userId}-${joinedAt}`} className="flex items-baseline justify-between gap-3">
              <span className="wrap-anywhere min-w-0">{name ?? 'Conta apagada'}</span>
              <time
                dateTime={joinedAt}
                className="shrink-0 font-mono text-muted-foreground text-xs tabular-nums"
              >
                {joinedAtFormatter.format(new Date(joinedAt))}
              </time>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
