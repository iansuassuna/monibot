'use client'

import { useEffect, useId, useRef } from 'react'
import {
  followLevel,
  levelPercentToDb,
  MIN_DBFS,
  type UseMicrophonePreviewResult,
} from '@/hooks/use-microphone-preview'

const BAR_HEIGHTS = [
  16, 16, 18, 18, 20, 20, 20, 18, 18, 16, 16, 16, 16, 16, 16, 18, 18, 20, 20, 18, 16, 16,
] as const
const REST_HEIGHT = 12
const VIEW_HEIGHT = 24
/** Often enough to follow a voice, rarely enough to be read. */
const TEXT_INTERVAL_MS = 100

interface MicrophoneMeterProps {
  active: boolean
  subscribeLevel: UseMicrophonePreviewResult['subscribeLevel']
}

/**
 * The 22-bar input meter. The level changes on every frame, so it goes straight to the DOM: React
 * renders the empty meter once. Only measured audio moves it, and stopping the test empties it at
 * once, because a decay would show a level that nobody is measuring.
 */
export function MicrophoneMeter({ active, subscribeLevel }: MicrophoneMeterProps) {
  const gradientId = useId()
  const meter = useRef<HTMLDivElement>(null)
  const readout = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!active) return
    const bars = [...(meter.current?.querySelectorAll<SVGGElement>('[data-bar]') ?? [])]
    const drawn = new Array<number>(bars.length).fill(0)
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let level = 0
    let lastReadingAt = performance.now()
    let lastTextAt = 0

    const drawBars = (lit: number) => {
      for (const [index, bar] of bars.entries()) {
        const fill = Math.min(1, Math.max(0, lit - index))
        if (drawn[index] === fill) continue
        drawn[index] = fill
        const [rest, active] = bar.children
        const height = REST_HEIGHT + ((BAR_HEIGHTS[index] ?? REST_HEIGHT) - REST_HEIGHT) * fill
        active?.setAttribute('height', String(height))
        active?.setAttribute('y', String((VIEW_HEIGHT - height) / 2))
        active?.setAttribute('opacity', String(fill))
        // Under a full bar, the gray one would show through at the edges.
        rest?.setAttribute('opacity', fill === 1 ? '0' : '1')
      }
    }
    const drawText = () => {
      meter.current?.setAttribute('aria-valuenow', String(Math.round(level)))
      if (readout.current) readout.current.textContent = `${levelPercentToDb(level)} dB`
    }

    const unsubscribe = subscribeLevel((measured) => {
      const now = performance.now()
      level = followLevel(level, measured, now - lastReadingAt)
      lastReadingAt = now
      const lit = (level / 100) * bars.length
      const textIsDue = now - lastTextAt >= TEXT_INTERVAL_MS
      if (!reducedMotion.matches) drawBars(lit)
      else if (textIsDue) drawBars(Math.round(lit))
      if (textIsDue) {
        lastTextAt = now
        drawText()
      }
    })
    return () => {
      unsubscribe()
      level = 0
      drawBars(0)
      drawText()
    }
  }, [active, subscribeLevel])

  return (
    <div
      ref={meter}
      data-slot="progress"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={0}
      aria-label="Nível de entrada do microfone"
      className="flex flex-col gap-1.5 pt-0.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-muted-foreground text-xs">
          Nível de entrada detectado
        </span>
        <span ref={readout} className="font-medium font-mono text-foreground text-xs tabular-nums">
          {`${MIN_DBFS} dB`}
        </span>
      </div>

      <svg viewBox={`0 0 412 ${VIEW_HEIGHT}`} className="h-6 w-full" aria-hidden="true">
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--primary)" />
            <stop offset="100%" stopColor="var(--success)" />
          </linearGradient>
        </defs>
        {BAR_HEIGHTS.map((_, index) => {
          const x = index * 19
          const bar = {
            x,
            y: (VIEW_HEIGHT - REST_HEIGHT) / 2,
            width: 12,
            height: REST_HEIGHT,
            rx: 3,
          }
          return (
            <g key={x} data-bar>
              <rect {...bar} fill="var(--input)" />
              <rect {...bar} fill={`url(#${gradientId})`} opacity={0} />
            </g>
          )
        })}
      </svg>

      <p className="text-muted-foreground text-xs leading-4">
        {active
          ? 'Fale uma frase curta para confirmar que as barras se movem.'
          : 'Clique em “Testar microfone” para conferir o nível da sua voz antes de entrar.'}
      </p>
    </div>
  )
}
