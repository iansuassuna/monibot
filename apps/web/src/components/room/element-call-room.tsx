'use client'

import { PanelRight } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useAwaitAgent, useEnterCall } from '@/hooks/queries/sessions'
import { presenceOnCallSuccess, RecallLimit } from '@/lib/agent-call'
import { AGENT_STATE_LABELS } from '@/lib/labels'
import { useAgentStateStore } from '@/stores/agent-state-store'
import { useRoomStore } from '@/stores/room-store'
import { AgentAwayNotice } from './agent-away-notice'
import { AgentEventsListener } from './agent-events-listener'
import { ElementCallFrame } from './element-call-frame'
import { EnterCallCard, type EnterCallStep } from './enter-call-card'
import { SidePanel } from './side-panel'

interface ElementCallRoomProps {
  sessionId: string
  sessionTitle: string
}

/**
 * The tutoring room as a MatrixRTC call: Element Call embedded with the student's own Matrix
 * account, MoniBot as a call member (its avatar, when on, is its video tile), and the transcript
 * and sources beside it from the agent's live events. An encrypted call opens only once MoniBot is in
 * it, and he is called back if he leaves while the student is there.
 */
export function ElementCallRoom({ sessionId, sessionTitle }: ElementCallRoomProps) {
  const router = useRouter()
  const credentials = useEnterCall(sessionId)
  const agentArrival = useAwaitAgent(sessionId)
  const [recallLimit] = useState(() => new RecallLimit())
  const [studentInCall, setStudentInCall] = useState(false)
  const agentPresent = useAgentStateStore((state) => state.agentPresent)
  const agentArrived = useAgentStateStore((state) => state.agentArrived)
  const agentState = useAgentStateStore((state) => state.state)
  const sidePanelOpen = useRoomStore((state) => state.sidePanelOpen)
  const toggleSidePanel = useRoomStore((state) => state.toggleSidePanel)

  const encrypted = credentials.data?.encrypted === true
  const callAgent = () =>
    agentArrival.mutate(
      { call: true },
      // Not in the mutation itself, which outlives this page: the store may be another session's.
      { onSuccess: presenceOnCallSuccess() }
    )
  const enter = () =>
    credentials.mutate(undefined, {
      onSuccess: (issued) => {
        if (issued.encrypted) agentArrival.mutate({ call: false })
      },
    })
  const recallAgent = () => {
    if (useAgentStateStore.getState().agentPresent || agentArrival.isPending) return
    if (recallLimit.take(Date.now())) callAgent()
  }
  const handleJoin = () => {
    if (!encrypted) return
    setStudentInCall(true)
    recallAgent()
  }
  const handleAgentAbsent = () => {
    if (studentInCall) recallAgent()
  }

  const enterStep = (): EnterCallStep => {
    if (credentials.isPending) return 'preparing'
    if (!credentials.data) return 'ready'
    // A successful but stale answer can leave the call unopened. Allow another attempt.
    return agentArrival.isError || agentArrival.isSuccess ? 'agent_missing' : 'calling_agent'
  }
  // An encrypted call opens once MoniBot has arrived, and stays open if he leaves.
  const openCall = !encrypted || agentArrived ? credentials.data : undefined

  return (
    <>
      {/* Outside the call: remounted when it opens, it would forget that MoniBot arrived. */}
      {credentials.data && (
        <AgentEventsListener sessionId={sessionId} onAgentAbsent={handleAgentAbsent} />
      )}
      {!openCall ? (
        <EnterCallCard
          title={sessionTitle}
          step={enterStep()}
          error={credentials.error ?? agentArrival.error}
          onContinue={credentials.data ? callAgent : enter}
        />
      ) : (
        <div className="flex h-[calc(100dvh-3.5rem)] flex-col gap-4 p-4">
          <header className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h1 className="truncate font-semibold text-lg">{sessionTitle}</h1>
              <p className="text-muted-foreground text-sm" aria-live="polite">
                MoniBot: {AGENT_STATE_LABELS[agentState]}
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={toggleSidePanel}
              aria-pressed={sidePanelOpen}
            >
              <PanelRight aria-hidden />
              Painel
            </Button>
          </header>
          {studentInCall && !agentPresent && (
            <AgentAwayNotice calling={agentArrival.isPending} onCall={callAgent} />
          )}
          <div
            className={
              sidePanelOpen
                ? 'grid min-h-0 flex-1 gap-4 lg:grid-cols-[1fr_24rem]'
                : 'flex min-h-0 flex-1'
            }
          >
            <section className="flex min-h-0 flex-1">
              <ElementCallFrame
                // New credentials get a new iframe: a previous widget API never hears its loads.
                key={openCall.accessToken}
                credentials={openCall}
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
