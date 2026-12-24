import type { CreateTutoringSession, TutoringSessionStatus } from '@monibot/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { rpc, unwrap } from '@/lib/rpc'

export const sessionKeys = {
  all: ['sessions'] as const,
  list: (status?: TutoringSessionStatus) => [...sessionKeys.all, 'list', status ?? 'all'] as const,
  participants: () => [...sessionKeys.all, 'participants'] as const,
  detail: (id: string) => [...sessionKeys.all, 'detail', id] as const,
}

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

export function useSession(id: string) {
  return useQuery({
    queryKey: sessionKeys.detail(id),
    queryFn: async ({ signal }) =>
      unwrap(await rpc.api.sessions[':id'].$get({ param: { id } }, { init: { signal } })),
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
 * Matrix login and call password for joining the session's call in embedded Element Call.
 * A mutation, not a query: every call issues an access token, so it must never be refetched or
 * cached.
 */
export function useMatrixCallCredentials(sessionId: string) {
  return useMutation({
    mutationFn: async () =>
      unwrap(
        await rpc.api.sessions[':id']['matrix-credentials'].$post({ param: { id: sessionId } })
      ),
  })
}
