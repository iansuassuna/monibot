import type { CreateTutoringSession, TutoringSessionStatus } from '@monibot/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { agentArrival } from '@/lib/agent-call'
import { rpc, unwrap } from '@/lib/rpc'

export const sessionKeys = {
  all: ['sessions'] as const,
  list: (status?: TutoringSessionStatus) => [...sessionKeys.all, 'list', status ?? 'all'] as const,
  open: () => [...sessionKeys.all, 'open'] as const,
  participants: () => [...sessionKeys.all, 'participants'] as const,
  turnCounts: () => [...sessionKeys.all, 'turn-counts'] as const,
  summary: (id: string) => [...sessionKeys.all, 'summary', id] as const,
}

/** Every session, with its experimental condition. Researchers only. */
export function useSessions(status?: TutoringSessionStatus) {
  return useQuery({
    queryKey: sessionKeys.list(status),
    queryFn: async ({ signal }) =>
      unwrap(
        await rpc.api.sessions.$get({ query: status ? { status } : {} }, { init: { signal } })
      ),
  })
}

/** Who joined each session's call. Researchers only. */
export function useSessionParticipants() {
  return useQuery({
    queryKey: sessionKeys.participants(),
    queryFn: async ({ signal }) =>
      unwrap(await rpc.api.sessions.participants.$get({}, { init: { signal } })),
  })
}

/** How many valid turns each session has. Researchers only. */
export function useSessionTurnCounts() {
  return useQuery({
    queryKey: sessionKeys.turnCounts(),
    queryFn: async ({ signal }) =>
      unwrap(await rpc.api.sessions['turn-counts'].$get({}, { init: { signal } })),
  })
}

/** Sessions a student can join, without their condition. */
export function useOpenSessions() {
  return useQuery({
    queryKey: sessionKeys.open(),
    queryFn: async ({ signal }) =>
      unwrap(await rpc.api.sessions.open.$get({}, { init: { signal } })),
  })
}

/** One session as a student sees it, without its condition. */
export function useSessionSummary(id: string) {
  return useQuery({
    queryKey: sessionKeys.summary(id),
    queryFn: async ({ signal }) =>
      unwrap(await rpc.api.sessions[':id'].summary.$get({ param: { id } }, { init: { signal } })),
  })
}

export function useCreateSession() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: CreateTutoringSession) =>
      unwrap(await rpc.api.sessions.$post({ json: input })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: sessionKeys.all }),
  })
}

export function useEndSession() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap(await rpc.api.sessions[':id'].end.$post({ param: { id } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: sessionKeys.all }),
  })
}

/**
 * Enters the session's call: returns the Matrix login for embedded Element Call.
 * A mutation, not a query: every call issues an access token, so it must never be refetched or
 * cached.
 */
export function useEnterCall(sessionId: string) {
  return useMutation({
    mutationFn: async () =>
      unwrap(await rpc.api.sessions[':id'].call.$post({ param: { id: sessionId } })),
  })
}

/**
 * Waits for MoniBot in the call, with a time limit. Entering the call already calls him;
 * `call` calls him again. Needs the session's events (`AgentEventsListener`), which tell of his
 * arrival.
 */
export function useAwaitAgent(sessionId: string) {
  return useMutation({
    mutationFn: async ({ call }: { call: boolean }) => {
      if (call) {
        const { outcome } = await unwrap(
          await rpc.api.sessions[':id'].call.agent.$post({ param: { id: sessionId } })
        )
        // No event may come, so the caller takes this answer for one.
        if (outcome === 'already_in_call') return outcome
      }
      await agentArrival()
      return 'arrived'
    },
  })
}
