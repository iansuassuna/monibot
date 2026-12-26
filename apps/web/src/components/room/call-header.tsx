'use client'

import type { AgentState } from '@monibot/types'
import { PanelRight } from 'lucide-react'
import { AgentStatePill } from '@/components/domain/agent-state-pill'
import { BrandMark } from '@/components/layout/brand-link'
import { Button } from '@/components/ui/button'
import { useRoomStore } from '@/stores/room-store'
import { CallSettings } from './call-settings'

interface CallHeaderProps {
  sessionTitle: string
  elapsedSeconds: number
  agentState: AgentState
  joining: boolean
  agentAway: boolean
}

function formatElapsedDuration(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(clamped / 60)
  const seconds = clamped % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

/** The only header of the open call. Nothing in it navigates, so a stray click cannot end the call. */
export function CallHeader({
  sessionTitle,
  elapsedSeconds,
  agentState,
  joining,
  agentAway,
}: CallHeaderProps) {
  const sidePanelOpen = useRoomStore((state) => state.sidePanelOpen)
  const toggleSidePanel = useRoomStore((state) => state.toggleSidePanel)

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-border border-b bg-background px-3 sm:grid sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-4 sm:px-5">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        <BrandMark />
        <h1 className="truncate font-semibold text-base text-foreground tracking-[-0.02em]">
          {sessionTitle}
        </h1>
        <time
          dateTime={`PT${elapsedSeconds}S`}
          className="shrink-0 font-medium font-mono text-muted-foreground text-xs tabular-nums"
        >
          {formatElapsedDuration(elapsedSeconds)}
        </time>
      </div>

      {/* Kept while empty: it holds the middle column. */}
      <div className="flex shrink-0 justify-center">
        {!agentAway && (
          <AgentStatePill
            state={agentState}
            joining={joining}
            showPrefix
            className="max-sm:w-30 max-sm:gap-1.5 max-sm:px-2.5"
          />
        )}
      </div>

      <div className="flex shrink-0 items-center justify-end gap-2">
        <CallSettings />
        <Button
          variant="outline"
          onClick={toggleSidePanel}
          aria-pressed={sidePanelOpen}
          className="rounded-lg aria-pressed:bg-accent aria-pressed:text-accent-foreground max-sm:size-9 max-sm:px-0"
        >
          <PanelRight aria-hidden="true" />
          <span className="max-sm:sr-only">Painel</span>
        </Button>
      </div>
    </header>
  )
}
