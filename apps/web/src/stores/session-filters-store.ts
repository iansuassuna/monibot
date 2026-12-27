import type { TutoringSession, TutoringSessionStatus } from '@monibot/types'
import { create } from 'zustand'
import { devtools } from 'zustand/middleware'
import { type ConditionMeta, getConditionMeta } from '@/components/domain/condition-badge'

export type StatusFilter = 'all' | TutoringSessionStatus
export type ConditionFilter = 'all' | ConditionMeta['key']

interface SessionFilters {
  status: StatusFilter
  condition: ConditionFilter
  query: string
  page: number
}

interface SessionFiltersStore extends SessionFilters {
  /** Another filter starts from its first page. */
  filter: (changes: Partial<Omit<SessionFilters, 'page'>>) => void
  setPage: (page: number) => void
  clear: () => void
}

const NO_FILTERS: SessionFilters = { status: 'all', condition: 'all', query: '', page: 1 }

/** Filters of the sessions table, kept while the researcher visits another page. */
export const useSessionFiltersStore = create<SessionFiltersStore>()(
  devtools(
    (set) => ({
      ...NO_FILTERS,
      filter: (changes) => set({ ...changes, page: 1 }),
      setPage: (page) => set({ page }),
      clear: () => set(NO_FILTERS),
    }),
    { name: 'session-filters-store' }
  )
)

export function matchesFilters(
  session: TutoringSession,
  { status, condition, query }: Pick<SessionFilters, 'status' | 'condition' | 'query'>
): boolean {
  if (status !== 'all' && session.status !== status) return false
  if (
    condition !== 'all' &&
    getConditionMeta(session.ragEnabled, session.avatarEnabled).key !== condition
  ) {
    return false
  }
  const text = `${session.title} ${session.matrixRoomId ?? ''}`.toLowerCase()
  return text.includes(query.trim().toLowerCase())
}
