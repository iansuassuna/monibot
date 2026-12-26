import { AlertTriangle, PhoneCall } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

interface AgentAwayNoticeProps {
  calling: boolean
  onCall: () => void
}

/** A strip above a call MoniBot has left, while he is called back and if he does not come. */
export function AgentAwayNotice({ calling, onCall }: AgentAwayNoticeProps) {
  if (calling) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex items-center gap-2.5 border-border border-b bg-muted/60 px-4 py-2.5 text-foreground text-sm"
      >
        <Spinner aria-hidden="true" className="size-4 shrink-0 text-primary" />
        <span>O MoniBot saiu da chamada. Chamando de novo…</span>
      </div>
    )
  }

  return (
    <Alert className="flex flex-wrap items-center justify-between gap-3 rounded-none border-0 border-warning/40 border-b bg-warning/10 px-4 py-3 text-foreground">
      <div className="flex items-start gap-2.5">
        <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning-ink" />
        <div className="flex flex-col gap-0.5">
          <AlertTitle className="font-semibold text-sm">O MoniBot não está na chamada</AlertTitle>
          <AlertDescription className="text-muted-foreground text-xs">
            Você pode chamá-lo de volta sem sair da sala.
          </AlertDescription>
        </div>
      </div>
      <Button size="sm" variant="outline" onClick={onCall} className="shrink-0 rounded-lg">
        <PhoneCall aria-hidden="true" className="size-3.5" />
        <span>Chamar o MoniBot</span>
      </Button>
    </Alert>
  )
}
