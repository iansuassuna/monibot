import type { CreateTutoringSession, ExperimentalCondition } from '@monibot/types'
import { create } from 'zustand'
import { devtools } from 'zustand/middleware'
import type { PipelineEntry } from '@/lib/pipelines'

interface SessionDraft {
  title: string
  condition: ExperimentalCondition | undefined
  /** The whole version, not its id: it is still shown after it leaves the catalog. */
  pipeline: PipelineEntry | undefined
  pipelineSearch: string
}

interface SessionDraftStore extends SessionDraft {
  /** The researcher left the dialog to manage pipelines, and it opens again on the way back. */
  isManagingPipelines: boolean
  /** The last content sent and its id, so that sending it again never creates a second session. */
  attempt: { content: string; requestId: string } | undefined
  edit: (changes: Partial<SessionDraft>) => void
  setManagingPipelines: (isManagingPipelines: boolean) => void
  /** The id of an attempt to create this session: the same one while nothing in it changes. */
  requestIdFor: (input: CreateTutoringSession) => string
  discard: () => void
}

const EMPTY = {
  title: '',
  condition: undefined,
  pipeline: undefined,
  pipelineSearch: '',
  isManagingPipelines: false,
  attempt: undefined,
}

/** A new session being filled in. In memory only: never in the URL nor in the browser's storage. */
export const useSessionDraftStore = create<SessionDraftStore>()(
  devtools(
    (set, get) => ({
      ...EMPTY,
      edit: (changes) => set(changes),
      setManagingPipelines: (isManagingPipelines) => set({ isManagingPipelines }),
      requestIdFor: (input) => {
        const content = JSON.stringify(input)
        const last = get().attempt
        if (last?.content === content) return last.requestId
        const requestId = crypto.randomUUID()
        set({ attempt: { content, requestId } })
        return requestId
      },
      discard: () => set(EMPTY),
    }),
    { name: 'session-draft-store' }
  )
)
