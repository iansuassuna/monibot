import type {
  CreateConnection,
  CreateConnectionRevision,
  SetConnectionCredential,
  UpdateConnection,
} from '@monibot/types'
import { useMutation, useMutationState, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { describeError } from '@/lib/errors'
import { rpc, unwrap } from '@/lib/rpc'

export const connectionKeys = {
  all: ['connections'] as const,
  list: () => [...connectionKeys.all, 'list'] as const,
  test: () => [...connectionKeys.all, 'test'] as const,
  providers: (revisionId: string, model: string) =>
    [...connectionKeys.all, 'providers', revisionId, model] as const,
}

/** Researchers only. */
export function useConnections() {
  return useQuery({
    queryKey: connectionKeys.list(),
    queryFn: async ({ signal }) => unwrap(await rpc.api.connections.$get({}, { init: { signal } })),
  })
}

const PROVIDERS_DELAY_MS = 250

/** Who can run a model on OpenRouter. Researchers only. */
export function useModelProviders({ revisionId, model }: { revisionId: string; model: string }) {
  return useQuery({
    queryKey: connectionKeys.providers(revisionId, model),
    queryFn: async ({ signal }) => {
      // The arrows pass through many models: the ones left behind are never asked about.
      await new Promise((resolve) => setTimeout(resolve, PROVIDERS_DELAY_MS))
      signal.throwIfAborted()
      return unwrap(
        await rpc.api.connections.revisions[':id'].providers.$get(
          { param: { id: revisionId }, query: { model } },
          { init: { signal } }
        )
      )
    },
    staleTime: 5 * 60_000,
    retry: false,
  })
}

export type ConnectionChange =
  | { kind: 'create'; input: CreateConnection }
  | { kind: 'address'; id: string; input: CreateConnectionRevision }
  | { kind: 'credential'; id: string; input: SetConnectionCredential }
  | { kind: 'update'; id: string; input: UpdateConnection }

async function saveConnection(change: ConnectionChange) {
  const { connections } = rpc.api
  switch (change.kind) {
    case 'create':
      return unwrap(await connections.$post({ json: change.input }))
    case 'address':
      return unwrap(
        await connections[':id'].revisions.$post({ param: { id: change.id }, json: change.input })
      )
    case 'credential':
      return unwrap(
        await connections[':id'].credential.$put({ param: { id: change.id }, json: change.input })
      )
    case 'update':
      return unwrap(await connections[':id'].$put({ param: { id: change.id }, json: change.input }))
  }
}

export function useSaveConnection() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: saveConnection,
    // The variables may have a credential, which must not stay in the cache after the form closes.
    gcTime: 0,
    onSettled: () => queryClient.invalidateQueries({ queryKey: connectionKeys.list() }),
  })
}

export function useTestConnection() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: connectionKeys.test(),
    mutationFn: async (id: string) =>
      unwrap(await rpc.api.connections[':id'].test.$post({ param: { id } })),
    onError: (error) => toast.error(describeError(error)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: connectionKeys.list() }),
  })
}

/** Connections being tested now, whoever asked for it. */
export function useConnectionsInTest(): ReadonlySet<unknown> {
  return new Set(
    useMutationState({
      filters: { mutationKey: connectionKeys.test(), status: 'pending' },
      select: ({ state }) => state.variables,
    })
  )
}
