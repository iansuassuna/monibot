'use client'

import { PanelRight } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { AgentStatePill } from '@/components/domain/agent-state-pill'
import { Button } from '@/components/ui/button'
import { useAwaitAgent, useEnterCall } from '@/hooks/queries/sessions'
import { presenceOnCallSuccess, RecallLimit } from '@/lib/agent-call'
import { describeError } from '@/lib/errors'
import { useAgentStateStore } from '@/stores/agent-state-store'
import { useRoomStore } from '@/stores/room-store'
import { AgentAwayNotice } from './agent-away-notice'
import { AgentEventsListener } from './agent-events-listener'
import {
  type CallEntryPhase,
  CallLobby,
  type CallLobbyJoinSelection,
  type CallLobbyProps,
} from './call-lobby'
import { ElementCallFrame } from './element-call-frame'
import { SidePanel } from './side-panel'

interface ElementCallRoomProps {
  sessionId: string
  sessionTitle: string
  sessionStatus: CallLobbyProps['sessionStatus']
}

function formatElapsedDuration(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(clamped / 60)
  const seconds = clamped % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

/**
 * The tutoring room as a MatrixRTC call: Element Call embedded with the student's own Matrix
 * account, MoniBot as a call member (its avatar, when on, is its video tile), and the transcript
 * and sources beside it from the agent's live events. The call opens only once MoniBot is in it,
 * and he is called back if he leaves while the student is there.
 */
export function ElementCallRoom({ sessionId, sessionTitle, sessionStatus }: ElementCallRoomProps) {
  const router = useRouter()
  const credentials = useEnterCall(sessionId)
  const agentArrival = useAwaitAgent(sessionId)
  const [recallLimit] = useState(() => new RecallLimit())
  const [studentInCall, setStudentInCall] = useState(false)
  const [preferredAudioDeviceLabel, setPreferredAudioDeviceLabel] = useState<string | null>(null)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const agentPresent = useAgentStateStore((state) => state.agentPresent)
  const agentArrived = useAgentStateStore((state) => state.agentArrived)
  const agentState = useAgentStateStore((state) => state.state)
  const sidePanelOpen = useRoomStore((state) => state.sidePanelOpen)
  const toggleSidePanel = useRoomStore((state) => state.toggleSidePanel)

  const callAgent = () =>
    agentArrival.mutate(
      { call: true },
      // Not in the mutation itself, which outlives this page: the store may be another session's.
      { onSuccess: presenceOnCallSuccess() }
    )
  const enter = () =>
    credentials.mutate(undefined, { onSuccess: () => agentArrival.mutate({ call: false }) })
  const recallAgent = () => {
    if (useAgentStateStore.getState().agentPresent || agentArrival.isPending) return
    if (recallLimit.take(Date.now())) callAgent()
  }
  const handleJoin = () => {
    setStudentInCall(true)
    recallAgent()
  }
  const handleAgentAbsent = () => {
    if (studentInCall) recallAgent()
  }

  const handleLobbyJoin = (selection: CallLobbyJoinSelection) => {
    setPreferredAudioDeviceLabel(selection.preferredAudioDeviceLabel)
    if (credentials.data) {
      callAgent()
      return
    }
    enter()
  }
  // It opens once MoniBot has arrived, and stays open if he leaves.
  const openCall = agentArrived ? credentials.data : undefined
  const agentAway = studentInCall && !agentPresent

  useEffect(() => {
    if (!openCall) {
      setElapsedSeconds(0)
      return
    }
    const startedAtMs = Date.now()
    setElapsedSeconds(0)
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAtMs) / 1000))
    }, 1000)
    return () => {
      window.clearInterval(timer)
    }
  }, [openCall])

  const entryPhase = (): CallEntryPhase => {
    if (credentials.isPending) return { kind: 'connecting' }
    if (!credentials.data) {
      if (credentials.error) {
        return {
          kind: 'error',
          message: describeError(credentials.error),
          canRetry: true,
        }
      }
      return { kind: 'ready' }
    }
    if (agentArrival.isPending) return { kind: 'waiting-agent' }
    if (agentArrival.error) {
      return {
        kind: 'error',
        message: describeError(agentArrival.error),
        canRetry: true,
      }
    }
    // A successful but stale answer can leave the call unopened. Allow another attempt.
    if (agentArrival.isSuccess) {
      return {
        kind: 'error',
        message: 'O MoniBot ainda não entrou na chamada. Tente novamente.',
        canRetry: true,
      }
    }
    return { kind: 'waiting-agent' }
  }

  return (
    <>
      {/* Outside the call: remounted when it opens, it would forget that MoniBot arrived. */}
      {credentials.data && (
        <AgentEventsListener sessionId={sessionId} onAgentAbsent={handleAgentAbsent} />
      )}
      {!openCall ? (
        <CallLobby
          sessionTitle={sessionTitle}
          sessionStatus={sessionStatus}
          phase={entryPhase()}
          onJoin={handleLobbyJoin}
        />
      ) : (
        <div className="flex h-[calc(100dvh-3.5rem)] flex-col gap-3 px-4 py-3">
          <header className="flex h-14 shrink-0 items-center justify-between gap-4 rounded-xl border border-border bg-card px-4">
            <div className="flex min-w-0 items-center gap-3">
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

            <div className="flex shrink-0 items-center justify-center">
              {!agentAway && (
                <AgentStatePill state={agentState} joining={!studentInCall} showPrefix />
              )}
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={toggleSidePanel}
              aria-pressed={sidePanelOpen}
              className="shrink-0"
            >
              <PanelRight aria-hidden="true" />
              Painel
            </Button>
          </header>

          {agentAway && <AgentAwayNotice calling={agentArrival.isPending} onCall={callAgent} />}

          <div
            className={
              sidePanelOpen
                ? 'grid min-h-0 flex-1 gap-4 max-lg:grid-rows-2 lg:grid-cols-[1fr_24rem]'
                : 'flex min-h-0 flex-1'
            }
          >
            <section className="flex min-h-0 flex-1">
              <ElementCallFrame
                // New credentials get a new iframe: a previous widget API never hears its loads.
                key={openCall.accessToken}
                credentials={openCall}
                preferredAudioDeviceLabel={preferredAudioDeviceLabel}
                onJoin={handleJoin}
                onHangup={() => router.push(`/evaluation/${sessionId}`)}
              />
            </section>
            {sidePanelOpen && <SidePanel />}
          </div>
        </div>
      )}
    </>
  )
}
