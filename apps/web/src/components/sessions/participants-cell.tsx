import type { SessionParticipant } from '@monibot/types'

const joinedAtFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
})

interface ParticipantsCellProps {
  /** Undefined while they are not loaded. */
  participants: SessionParticipant[] | undefined
}

export function ParticipantsCell({ participants }: ParticipantsCellProps) {
  if (!participants?.length) return <span className="text-muted-foreground">—</span>
  return (
    <ul className="space-y-1">
      {participants.map(({ userId, name, joinedAt }) => (
        <li key={`${userId}-${joinedAt}`}>
          {name ?? 'Conta apagada'}
          <span className="block text-muted-foreground text-xs">
            {joinedAtFormatter.format(new Date(joinedAt))}
          </span>
        </li>
      ))}
    </ul>
  )
}
