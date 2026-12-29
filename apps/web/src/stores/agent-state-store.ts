import type {
  AgentSource,
  AgentSpeechEvent,
  AgentState,
  AgentStateEvent,
  StudentSpeechEvent,
} from '@monibot/types'
import { create } from 'zustand'
import { devtools } from 'zustand/middleware'

export interface TranscriptEntry {
  id: string
  /** The same from the first sign of a message to its final text, unlike `id`: see `turnId`. */
  key: string
  role: 'student' | 'agent'
  text: string
  at: number
  /** Still being said: the text changes until the final one arrives. */
  live?: boolean
  /** Of the student's words, while `live`. */
  confirmedLength?: number
  awaitingWords?: boolean
}

/** The question being asked. Its turn is known only when it is complete, or goes on. */
interface StudentSpeech extends StudentSpeechEvent {
  key: string
}

interface AgentStateStore {
  state: AgentState
  transcript: TranscriptEntry[]
  /** The question being asked, while the student speaks. Shown through `conversationOf`. */
  studentSpeech: StudentSpeech | null
  sources: AgentSource[]
  /**
   * Whether any answer has brought sources. Answers without them send an empty list, with or
   * without RAG, so `sources` alone cannot tell whether the page may show the sources section.
   */
  sourcesShown: boolean
  /** Whether the sources section, once shown, has its content on screen. */
  sourcesOpen: boolean
  /** The last question whose answer brought sources: each one opens the section only once. */
  sourcesTurnId: string | null
  lastEventAt: number
  /** Whether MoniBot is in the call. */
  presenceRevision: number
  agentPresent: boolean
  /** Whether MoniBot has been in the call since this page began to follow the session. */
  agentArrived: boolean
  applyEvent: (event: AgentStateEvent) => void
  applySpeech: (event: AgentSpeechEvent) => void
  applyStudentSpeech: (event: StudentSpeechEvent) => void
  applyPresence: (present: boolean) => void
  toggleSources: () => void
  reset: () => void
}

const initialState = {
  state: 'idle' as AgentState,
  transcript: [] as TranscriptEntry[],
  studentSpeech: null as StudentSpeech | null,
  sources: [] as AgentSource[],
  sourcesShown: false,
  sourcesOpen: true,
  sourcesTurnId: null as string | null,
  lastEventAt: 0,
  presenceRevision: 0,
  agentPresent: false,
  agentArrived: false,
}

const studentEntryId = (turnId: string) => `${turnId}-student`

/** The transcript with what the student is saying now, in the place where it will stay. */
export function conversationOf({
  transcript,
  studentSpeech,
}: Pick<AgentStateStore, 'transcript' | 'studentSpeech'>): TranscriptEntry[] {
  if (!studentSpeech) return transcript
  const { key, turnId, text, at, confirmedLength, awaitingWords } = studentSpeech
  const id = turnId ? studentEntryId(turnId) : key
  const words = { text, confirmedLength, awaitingWords }
  const entry = { id, key, role: 'student', at, live: true, ...words } as const
  const shown = transcript.findIndex((known) => known.id === id)
  return shown === -1 ? [...transcript, entry] : transcript.with(shown, entry)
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
            const id = studentEntryId(turnId)
            // A question the student went on with comes again, complete, under the same turn.
            const partial = transcript.findIndex((shown) => shown.id === id)
            const entry = {
              id,
              key: transcript[partial]?.key ?? current.studentSpeech?.key ?? id,
              role: 'student',
              text: event.studentTranscript,
              at: event.at,
            } as const
            if (partial === -1) transcript.push(entry)
            else transcript[partial] = entry
          }
          if (event.agentResponse) {
            const id = `${event.speechId ?? turnId}-agent`
            const spoken = transcript.findIndex((shown) => shown.id === id)
            const entry = {
              id,
              key: id,
              role: 'agent',
              text: event.agentResponse,
              at: event.at,
            } as const
            if (spoken === -1) transcript.push(entry)
            // It keeps its place and the time it began, even if the student has spoken since.
            else transcript[spoken] = { ...entry, at: transcript[spoken]?.at ?? event.at }
          }
          const sources = event.sources ?? current.sources
          const bringsSources = Boolean(event.sources?.length) && turnId !== current.sourcesTurnId
          return {
            state: event.state,
            lastEventAt: event.at,
            transcript,
            studentSpeech: event.studentTranscript ? null : current.studentSpeech,
            sources,
            sourcesShown: current.sourcesShown || sources.length > 0,
            sourcesOpen: current.sourcesOpen || bringsSources,
            sourcesTurnId: bringsSources ? turnId : current.sourcesTurnId,
          }
        }),
      applySpeech: ({ speechId, at, text }) =>
        set((current) => {
          const id = `${speechId}-agent`
          const index = current.transcript.findIndex((shown) => shown.id === id)
          const shown = current.transcript[index]
          if (!shown) {
            const entry = { id, key: id, role: 'agent', text, at, live: true } as const
            return { transcript: [...current.transcript, entry] }
          }
          // The final text has already arrived, or the words came out of order.
          if (!shown.live || text.length <= shown.text.length) return current
          return { transcript: current.transcript.with(index, { ...shown, text }) }
        }),
      applyStudentSpeech: (event) =>
        set((current) => {
          if (event.at < current.lastEventAt || event.at < (current.studentSpeech?.at ?? 0)) {
            return current
          }
          if (!event.text && !event.awaitingWords) return { studentSpeech: null }
          const { turnId } = event
          const shown = turnId && current.transcript.find(({ id }) => id === studentEntryId(turnId))
          const key = (shown || current.studentSpeech)?.key ?? `student-speech-${event.at}`
          return { studentSpeech: { ...event, key } }
        }),
      applyPresence: (present) =>
        set((current) => ({
          presenceRevision: current.presenceRevision + 1,
          agentPresent: present,
          // Comes with every (re)connection: what was being said may have changed meanwhile.
          studentSpeech: null,
          agentArrived: current.agentArrived || present,
        })),
      toggleSources: () => set(({ sourcesOpen }) => ({ sourcesOpen: !sourcesOpen })),
      reset: () =>
        set((current) => ({ ...initialState, presenceRevision: current.presenceRevision + 1 })),
    }),
    { name: 'agent-state-store' }
  )
)
