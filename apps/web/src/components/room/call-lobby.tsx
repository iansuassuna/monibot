'use client'

import { AlertCircle, Check, Mic, MicOff, MonitorOff, RefreshCw, ShieldCheck } from 'lucide-react'
import { useId } from 'react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { type MicrophonePreviewStatus, useMicrophonePreview } from '@/hooks/use-microphone-preview'
import { MicrophoneMeter } from './microphone-meter'

export type CallEntryPhase =
  | { kind: 'ready' }
  | { kind: 'connecting' }
  | { kind: 'waiting-agent' }
  | { kind: 'error'; message: string; canRetry?: boolean }

export interface CallLobbyJoinSelection {
  preferredAudioDeviceLabel: string | null
}

export interface CallLobbyProps {
  sessionTitle: string
  sessionStatus: 'scheduled' | 'active'
  phase: CallEntryPhase
  onJoin: (selection: CallLobbyJoinSelection) => void
}

/**
 * Controlled pre-call lobby screen (Stitch Screen 5) that prepares microphone selection and
 * level verification while preserving strict participant experimental blinding.
 */
export function CallLobby({ sessionTitle, sessionStatus, phase, onJoin }: CallLobbyProps) {
  const titleId = useId()
  const mic = useMicrophonePreview()

  const isBusyPhase = phase.kind === 'connecting' || phase.kind === 'waiting-agent'
  const isFinal = phase.kind === 'error' && phase.canRetry === false

  const handleJoinClick = () => {
    const selection: CallLobbyJoinSelection = {
      preferredAudioDeviceLabel: mic.preferredAudioDeviceLabel,
    }
    mic.stopPreview()
    onJoin(selection)
  }

  const deviceOptions =
    mic.devices.length > 0
      ? mic.devices
      : [
          {
            deviceId: 'default',
            label: 'Microfone padrão do sistema',
            rawLabel: '',
          },
        ]

  const currentSelectValue = deviceOptions.some((item) => item.deviceId === mic.selectedDeviceId)
    ? mic.selectedDeviceId
    : (deviceOptions[0]?.deviceId ?? 'default')

  return (
    <main className="flex min-h-[calc(100dvh-3.5rem)] flex-col items-center justify-center px-4 py-6 sm:px-6">
      <div className="flex w-full max-w-lg flex-col items-center gap-4">
        <Card
          aria-labelledby={titleId}
          className="w-full gap-5 rounded-xl bg-card p-6 text-card-foreground ring-1 ring-foreground/10 sm:p-7"
        >
          <div className="flex flex-wrap items-center gap-2">
            {sessionStatus === 'active' ? (
              <Badge
                variant="success"
                className="gap-1.5 rounded-full px-2.5 py-1 font-medium text-xs"
              >
                <span aria-hidden="true" className="size-1.5 rounded-full bg-success" />
                Em andamento
              </Badge>
            ) : (
              <Badge
                variant="secondary"
                className="gap-1.5 rounded-full px-2.5 py-1 font-medium text-xs"
              >
                Agendada
              </Badge>
            )}

            <Badge
              variant="secondary"
              className="rounded-full bg-muted px-2.5 py-1 font-medium text-muted-foreground text-xs"
            >
              Sessão de pesquisa
            </Badge>
          </div>

          <div className="flex flex-col gap-1">
            <h1
              id={titleId}
              className="text-balance font-semibold text-2xl text-foreground leading-[30px] tracking-[-0.02em]"
            >
              {sessionTitle}
            </h1>
            <p className="font-medium text-[13px] text-muted-foreground leading-[18px]">
              Fundamentos de Programação · Monitoria por voz
            </p>
          </div>

          <p className="text-pretty text-muted-foreground text-sm leading-5">
            Você vai conversar por voz com o MoniBot numa chamada do Element Call. Permita o acesso
            ao microfone quando o navegador pedir.
          </p>

          <div
            data-slot="item"
            className="flex flex-col gap-3 rounded-xl border border-border bg-muted/70 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[13px] text-foreground">
                Verificação do microfone
              </span>
              <MicrophoneStatusBadge status={mic.status} />
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Select
                value={currentSelectValue}
                onValueChange={(value) => {
                  void mic.selectDevice(value)
                }}
                disabled={isBusyPhase || mic.status === 'requesting'}
              >
                <SelectTrigger
                  aria-label="Selecionar microfone"
                  className="h-9 min-w-0 w-full flex-1 overflow-hidden rounded-lg border-input bg-card px-3 font-medium text-[13px] text-foreground hover:border-primary/60 data-[size=default]:h-9"
                >
                  <span className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden *:data-[slot=select-value]:block *:data-[slot=select-value]:truncate">
                    <Mic aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                    <SelectValue placeholder="Microfone padrão do sistema" />
                  </span>
                </SelectTrigger>
                <SelectContent position="popper">
                  {deviceOptions.map((device) => (
                    <SelectItem key={device.deviceId} value={device.deviceId}>
                      {device.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {mic.isPreviewActive ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={mic.stopPreview}
                  disabled={isBusyPhase}
                  className="h-9 shrink-0 rounded-lg px-3 text-xs sm:w-38"
                >
                  Pausar teste
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void mic.startPreview()
                  }}
                  disabled={isBusyPhase || mic.status === 'requesting'}
                  className="h-9 shrink-0 rounded-lg px-3 text-xs sm:w-38"
                >
                  {mic.status === 'requesting' ? (
                    <>
                      <Spinner aria-hidden="true" className="size-3.5" />
                      Autorizando…
                    </>
                  ) : mic.status === 'denied' ||
                    mic.status === 'no-device' ||
                    mic.status === 'busy' ||
                    mic.status === 'error' ? (
                    <>
                      <RefreshCw aria-hidden="true" className="size-3.5" />
                      Testar novamente
                    </>
                  ) : (
                    <>
                      <Mic aria-hidden="true" className="size-3.5" />
                      Testar microfone
                    </>
                  )}
                </Button>
              )}
            </div>

            <MicrophoneMeter active={mic.isPreviewActive} subscribeLevel={mic.subscribeLevel} />

            {mic.errorMessage && (
              <Alert
                variant={mic.status === 'denied' ? 'destructive' : 'default'}
                className="rounded-lg border-border bg-card px-3 py-2.5"
              >
                <MicOff aria-hidden="true" className="size-4" />
                <AlertTitle className="text-xs font-semibold">
                  {mic.status === 'denied'
                    ? 'Acesso ao microfone bloqueado'
                    : mic.status === 'no-device'
                      ? 'Microfone não detectado'
                      : 'Verificação de áudio indisponível'}
                </AlertTitle>
                <AlertDescription className="text-xs leading-4">
                  {mic.errorMessage}
                </AlertDescription>
              </Alert>
            )}
          </div>

          <div className="flex flex-col gap-2.5">
            <Alert
              role="note"
              className="rounded-xl border-border bg-muted/40 px-3.5 py-3 text-muted-foreground"
            >
              <MonitorOff aria-hidden="true" className="size-4 text-muted-foreground" />
              <AlertDescription className="text-[12.5px] text-muted-foreground leading-[18px]">
                Você pode compartilhar sua tela durante a chamada, mas o MoniBot ouve apenas a sua
                voz e não enxerga o que aparece na tela.
              </AlertDescription>
            </Alert>

            <Alert
              role="note"
              className="rounded-xl border-border bg-muted/40 px-3.5 py-3 text-muted-foreground"
            >
              <ShieldCheck aria-hidden="true" className="size-4 text-muted-foreground" />
              <AlertDescription className="text-[12.5px] text-muted-foreground leading-[18px]">
                Esta monitoria faz parte de um estudo acadêmico. O áudio, a transcrição e os tempos
                de resposta são registrados de forma anonimizada para pesquisa, seguidos de uma
                avaliação rápida de 3 minutos.
              </AlertDescription>
            </Alert>
          </div>

          {phase.kind === 'error' && (
            <Alert variant="destructive" className="rounded-xl px-3.5 py-3">
              <AlertCircle aria-hidden="true" className="size-4" />
              <AlertTitle className="text-sm font-semibold">
                Não foi possível iniciar a chamada
              </AlertTitle>
              <AlertDescription className="text-xs leading-4">{phase.message}</AlertDescription>
            </Alert>
          )}

          {!isFinal && (
            <Button
              type="button"
              size="lg"
              onClick={handleJoinClick}
              disabled={isBusyPhase}
              className="h-11 w-full rounded-lg text-sm font-medium"
            >
              {phase.kind === 'connecting' ? (
                <>
                  <Spinner aria-hidden="true" className="size-4" />
                  <span>Preparando a chamada…</span>
                </>
              ) : phase.kind === 'waiting-agent' ? (
                <>
                  <Spinner aria-hidden="true" className="size-4" />
                  <span>Chamando o MoniBot…</span>
                </>
              ) : phase.kind === 'error' ? (
                <>
                  <RefreshCw aria-hidden="true" className="size-4" />
                  <span>Tentar novamente</span>
                </>
              ) : (
                <>
                  <Mic aria-hidden="true" className="size-4" />
                  <span>Entrar na monitoria</span>
                </>
              )}
            </Button>
          )}
        </Card>

        <p className="text-center text-[13px] text-muted-foreground">
          Precisa de ajuda técnica? Procure o monitor ou pesquisador responsável pela turma.
        </p>
      </div>
    </main>
  )
}

function MicrophoneStatusBadge({ status }: { status: MicrophonePreviewStatus }) {
  switch (status) {
    case 'granted':
      return (
        <Badge
          variant="success"
          className="microphone-status gap-1 rounded-full px-2 py-0.5 font-medium text-xs"
        >
          <Check aria-hidden="true" className="size-3" />
          Microfone autorizado
        </Badge>
      )
    case 'requesting':
      return (
        <Badge
          variant="secondary"
          className="microphone-status gap-1 rounded-full px-2 py-0.5 font-medium text-xs"
        >
          <Spinner aria-hidden="true" className="size-3" />
          Solicitando acesso
        </Badge>
      )
    case 'denied':
      return (
        <Badge
          variant="destructive"
          className="microphone-status gap-1 rounded-full px-2 py-0.5 font-medium text-xs"
        >
          Permissão bloqueada
        </Badge>
      )
    case 'no-device':
      return (
        <Badge
          variant="warning"
          className="microphone-status gap-1 rounded-full px-2 py-0.5 font-medium text-xs"
        >
          Sem microfone
        </Badge>
      )
    case 'busy':
      return (
        <Badge
          variant="warning"
          className="microphone-status gap-1 rounded-full px-2 py-0.5 font-medium text-xs"
        >
          Dispositivo ocupado
        </Badge>
      )
    case 'unsupported':
    case 'error':
      return (
        <Badge
          variant="warning"
          className="microphone-status gap-1 rounded-full px-2 py-0.5 font-medium text-xs"
        >
          Verificação indisponível
        </Badge>
      )
    case 'idle':
      return (
        <Badge
          variant="secondary"
          className="microphone-status rounded-full bg-card px-2 py-0.5 font-medium text-muted-foreground text-xs ring-1 ring-border"
        >
          Pronto para testar
        </Badge>
      )
  }
}
