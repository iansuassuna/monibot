import type { AgentSource, AgentSpeechEvent, AgentState, AgentStateEvent } from '@monibot/types'
import { create } from 'zustand'
import { devtools } from 'zustand/middleware'

export interface TranscriptEntry {
  id: string
  role: 'student' | 'agent'
  text: string
  at: number
  /** MoniBot is still saying it: the text grows until the final one arrives. */
  live?: boolean
}

interface AgentStateStore {
  state: AgentState
  transcript: TranscriptEntry[]
  sources: AgentSource[]
  /**
   * Whether any answer has brought sources. Answers without them send an empty list, with or
   * without RAG, so `sources` alone cannot tell whether the page may show the sources section.
   */
  sourcesShown: boolean
  lastEventAt: number
  /** Whether MoniBot is in the call. */
  presenceRevision: number
  agentPresent: boolean
  /** Whether MoniBot has been in the call since this page began to follow the session. */
  agentArrived: boolean
  applyEvent: (event: AgentStateEvent) => void
  applySpeech: (event: AgentSpeechEvent) => void
  applyPresence: (present: boolean) => void
  reset: () => void
}

const initialState = {
  state: 'idle' as AgentState,
  transcript: [] as TranscriptEntry[],
  sources: [] as AgentSource[],
  sourcesShown: false,
  lastEventAt: 0,
  presenceRevision: 0,
  agentPresent: false,
  agentArrived: false,
}

/** Real-time agent state, from the API's SSE stream. */
export const useAgentStateStore = create<AgentStateStore>()(
  devtools(
    (set) => ({
      ...initialState,
      applyEvent: (event) =>
        set((current) => {
          // SSE delivery is not ordered across reconnects, and each one starts with a snapshot of the
          // last state, which the page may already have moved past.
          if (event.at < current.lastEventAt) return current
          const transcript = [...current.transcript]
          const turnId = event.turnId ?? String(event.at)
          if (event.studentTranscript) {
            const id = `${turnId}-student`
            const entry = {
              id,
              role: 'student',
              text: event.studentTranscript,
              at: event.at,
            } as const
            // A question the student went on with comes again, complete, under the same turn.
            const partial = transcript.findIndex((shown) => shown.id === id)
            if (partial === -1) transcript.push(entry)
            else transcript[partial] = entry
          }
          if (event.agentResponse) {
            const id = `${event.speechId ?? turnId}-agent`
            const spoken = transcript.findIndex((shown) => shown.id === id)
            const entry = { id, role: 'agent', text: event.agentResponse, at: event.at } as const
            if (spoken === -1) transcript.push(entry)
            // It keeps its place and the time it began, even if the student has spoken since.
            else transcript[spoken] = { ...entry, at: transcript[spoken]?.at ?? event.at }
          }
          const sources = event.sources ?? current.sources
          return {
            state: event.state,
            lastEventAt: event.at,
            transcript,
            sources,
            sourcesShown: current.sourcesShown || sources.length > 0,
          }
        }),
      applySpeech: ({ speechId, at, text }) =>
        set((current) => {
          const id = `${speechId}-agent`
          const index = current.transcript.findIndex((shown) => shown.id === id)
          const shown = current.transcript[index]
          if (!shown) {
            const entry = { id, role: 'agent', text, at, live: true } as const
            return { transcript: [...current.transcript, entry] }
          }
          // The final text has already arrived, or the words came out of order.
          if (!shown.live || text.length <= shown.text.length) return current
          return { transcript: current.transcript.with(index, { ...shown, text }) }
        }),
      applyPresence: (present) =>
        set((current) => ({
          presenceRevision: current.presenceRevision + 1,
          agentPresent: present,
          agentArrived: current.agentArrived || present,
        })),
      reset: () =>
        set((current) => ({ ...initialState, presenceRevision: current.presenceRevision + 1 })),
    }),
    { name: 'agent-state-store' }
  )
)
