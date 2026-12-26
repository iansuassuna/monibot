import { LoaderCircle, Mic } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { describeError } from '@/lib/errors'

/** What the student waits for; `agent_missing`: MoniBot was called and did not come. */
export type EnterCallStep = 'ready' | 'preparing' | 'calling_agent' | 'agent_missing'

const BUTTON_LABELS: Record<EnterCallStep, string> = {
  ready: 'Entrar na monitoria',
  preparing: 'Preparando a chamada…',
  calling_agent: 'Chamando o MoniBot…',
  agent_missing: 'Tentar de novo',
}

interface EnterCallCardProps {
  title: string
  step: EnterCallStep
  error: Error | null
  /** Enters the call or, when MoniBot did not come, calls him again. */
  onContinue: () => void
}

/** The page before the call opens. */
export function EnterCallCard({ title, step, error, onContinue }: EnterCallCardProps) {
  const callingAgent = step === 'calling_agent'
  return (
    <main className="flex min-h-[calc(100dvh-3.5rem)] items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>
            Você vai conversar por voz com o MoniBot numa chamada do Element Call. Permita o acesso
            ao microfone quando o navegador pedir.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {error && <Alert variant="destructive">{describeError(error)}</Alert>}
          {/* Always there: a live region that appears with its text already in it is not announced. */}
          <p role="status" className="text-muted-foreground text-sm empty:hidden">
            {callingAgent && 'Chamando o MoniBot. A chamada abre assim que ele entrar.'}
          </p>
          <Button onClick={onContinue} disabled={step === 'preparing' || callingAgent}>
            {callingAgent ? (
              <LoaderCircle className="motion-safe:animate-spin" aria-hidden />
            ) : (
              <Mic aria-hidden />
            )}
            {BUTTON_LABELS[step]}
          </Button>
        </CardContent>
      </Card>
    </main>
  )
}
