import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

interface AgentAwayNoticeProps {
  calling: boolean
  onCall: () => void
}

/** Shown over a call MoniBot has left, while he is called back and if he does not come. */
export function AgentAwayNotice({ calling, onCall }: AgentAwayNoticeProps) {
  if (calling) {
    return (
      <p role="status" className="rounded-lg border px-4 py-3 text-sm">
        O MoniBot saiu da chamada. Chamando de novo…
      </p>
    )
  }
  return (
    <Alert className="flex flex-wrap items-center justify-between gap-3">
      O MoniBot não está na chamada.
      <Button size="sm" onClick={onCall}>
        Chamar o MoniBot
      </Button>
    </Alert>
  )
}
