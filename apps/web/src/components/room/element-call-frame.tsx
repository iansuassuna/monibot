'use client'

import type { StudentCallCredentials } from '@monibot/types'
import { AlertCircle } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { type ElementCallHostHandle, startElementCallHost } from '@/lib/element-call/widget-host'
import { useThemeStore } from '@/stores/theme-store'

interface ElementCallFrameProps {
  credentials: StudentCallCredentials
  preferredAudioDeviceLabel?: string | null
  onJoin: () => void
  onHangup: () => void
}

/** Element Call embedded as a widget, hosted with the student's Matrix credentials. */
export function ElementCallFrame({
  credentials,
  preferredAudioDeviceLabel = null,
  onJoin,
  onHangup,
}: ElementCallFrameProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const hostRef = useRef<ElementCallHostHandle | null>(null)
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme)
  const initialThemeRef = useRef(resolvedTheme)
  const latestThemeRef = useRef(resolvedTheme)
  latestThemeRef.current = resolvedTheme

  // Latest handlers without restarting the call when the parent re-renders.
  const join = useEffectEvent(onJoin)
  const hangup = useEffectEvent(onHangup)
  const [failed, setFailed] = useState(false)

  // The widget host is an external system (Matrix client + postMessage bridge) bound to the iframe.
  useEffect(() => {
    const iframe = iframeRef.current
    if (!iframe) return
    let activeHandle: ElementCallHostHandle | undefined
    const controller = new AbortController()
    startElementCallHost(
      iframe,
      credentials,
      { onJoin: () => join(), onHangup: () => hangup() },
      controller.signal,
      {
        theme: initialThemeRef.current,
        preferredAudioDeviceLabel,
      }
    ).then(
      (handle) => {
        if (controller.signal.aborted) {
          handle.stop()
          return
        }
        activeHandle = handle
        hostRef.current = handle
        // Sync if the student switched theme while the Matrix client was starting.
        if (latestThemeRef.current !== initialThemeRef.current) {
          handle.setTheme(latestThemeRef.current)
        }
      },
      () => setFailed(true)
    )
    return () => {
      controller.abort()
      if (hostRef.current === activeHandle) {
        hostRef.current = null
      }
      activeHandle?.stop()
    }
  }, [credentials, preferredAudioDeviceLabel])

  // Switch Element Call's Compound theme live without remounting the iframe or dropping media.
  useEffect(() => {
    hostRef.current?.setTheme(resolvedTheme)
  }, [resolvedTheme])

  if (failed) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-4 bg-call-surface p-6">
        <Alert variant="destructive" className="max-w-md rounded-xl">
          <AlertCircle aria-hidden="true" className="size-4" />
          <AlertTitle className="font-semibold text-sm">
            Não foi possível abrir a chamada
          </AlertTitle>
          <AlertDescription>Recarregue a página para tentar novamente.</AlertDescription>
        </Alert>
        <Button asChild variant="outline" className="rounded-lg">
          <Link href="/">Voltar às minhas monitorias</Link>
        </Button>
      </div>
    )
  }

  return (
    <iframe
      ref={iframeRef}
      title="Chamada da monitoria (Element Call)"
      className="block h-full w-full bg-call-surface"
      allow="microphone; camera; display-capture; autoplay; clipboard-write; speaker-selection; screen-wake-lock"
    />
  )
}
