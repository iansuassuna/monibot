'use client'

import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useState } from 'react'
import { useAwaitAgent, useEnterCall } from '@/hooks/queries/sessions'
import { presenceOnCallSuccess, RecallLimit } from '@/lib/agent-call'
import { canRetry, describeError } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { useAgentStateStore } from '@/stores/agent-state-store'
import { useRoomStore } from '@/stores/room-store'
import { AgentAwayNotice } from './agent-away-notice'
import { AgentEventsListener } from './agent-events-listener'
import { CallHeader } from './call-header'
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
  /** The site's header, for the entry screen only: the call has its own. */
  siteHeader: ReactNode
  sessionTitle: string
  sessionStatus: CallLobbyProps['sessionStatus']
}

/**
 * The tutoring room as a MatrixRTC call: Element Call embedded with the student's own Matrix
 * account, MoniBot as a call member (its avatar, when on, is its video tile), and the transcript
 * and sources beside it from the agent's live events. The call opens only once MoniBot is in it,
 * and he is called back if he leaves while the student is there.
 */
export function ElementCallRoom({
  sessionId,
  siteHeader,
  sessionTitle,
  sessionStatus,
}: ElementCallRoomProps) {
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
  const sidePanelToggles = useRoomStore((state) => state.sidePanelToggles)
  // The panel that opens with the call is not a movement the student asked for.
  const [initialToggles] = useState(sidePanelToggles)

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
          canRetry: canRetry(credentials.error),
        }
      }
      return { kind: 'ready' }
    }
    if (agentArrival.isPending) return { kind: 'waiting-agent' }
    if (agentArrival.error) {
      return {
        kind: 'error',
        message: describeError(agentArrival.error),
        canRetry: canRetry(agentArrival.error),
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
        <>
          {siteHeader}
          <CallLobby
            sessionTitle={sessionTitle}
            sessionStatus={sessionStatus}
            phase={entryPhase()}
            onJoin={handleLobbyJoin}
          />
        </>
      ) : (
        <div className="flex h-dvh flex-col overflow-hidden">
          <CallHeader
            sessionTitle={sessionTitle}
            elapsedSeconds={elapsedSeconds}
            agentState={agentState}
            joining={!studentInCall}
            agentAway={agentAway}
          />

          {agentAway && <AgentAwayNotice calling={agentArrival.isPending} onCall={callAgent} />}

          {/* Only classes may change around the iframe: a new parent reloads it and drops the call. */}
          <div
            className={cn(
              'grid min-h-0 flex-1',
              sidePanelOpen &&
                'grid-rows-2 room-wide:grid-cols-[minmax(0,1fr)_min(24rem,45%)] room-wide:grid-rows-1'
            )}
          >
            <main className="min-h-0 min-w-0">
              <ElementCallFrame
                // New credentials get a new iframe: a previous widget API never hears its loads.
                key={openCall.accessToken}
                credentials={openCall}
                preferredAudioDeviceLabel={preferredAudioDeviceLabel}
                onJoin={handleJoin}
                onHangup={() => router.push(`/evaluation/${sessionId}`)}
              />
            </main>
            {sidePanelOpen && <SidePanel arriving={sidePanelToggles !== initialToggles} />}
          </div>
        </div>
      )}
    </>
  )
}
