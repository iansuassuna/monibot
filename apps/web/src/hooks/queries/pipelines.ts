import type {
  ArchivePipeline,
  CreateManagedPipeline,
  PublishPipeline,
  RestorePipelineVersion,
  SavePipelineDraft,
  SetDefaultPipeline,
} from '@monibot/types'
import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { rpc, unwrap } from '@/lib/rpc'

export const pipelineKeys = {
  all: ['pipelines'] as const,
  offered: () => [...pipelineKeys.all, 'offered'] as const,
  managed: () => [...pipelineKeys.all, 'managed'] as const,
  catalog: () => [...pipelineKeys.all, 'catalog'] as const,
  versions: (id: string | undefined) => [...pipelineKeys.all, 'versions', id] as const,
}

/**
 * What a session can be created with now. Always asked again when a screen opens: a version may
 * have left the catalog in the meantime. Researchers only.
 */
export function usePipelines() {
  return useQuery({
    queryKey: pipelineKeys.offered(),
    queryFn: async ({ signal }) => unwrap(await rpc.api.pipelines.$get({}, { init: { signal } })),
    refetchOnMount: 'always',
  })
}

/** Everything the page Pipelines edits. Asked again on every visit: other researchers edit too. */
export function useManagedPipelines() {
  return useQuery({
    queryKey: pipelineKeys.managed(),
    queryFn: async ({ signal }) =>
      unwrap(await rpc.api.pipelines.managed.$get({}, { init: { signal } })),
    refetchOnMount: 'always',
  })
}

/** Connections, models and starting points for the editor. */
export function usePipelineCatalog() {
  return useQuery({
    queryKey: pipelineKeys.catalog(),
    queryFn: async ({ signal }) =>
      unwrap(await rpc.api.pipelines.catalog.$get({}, { init: { signal } })),
    refetchOnMount: 'always',
  })
}

export function usePipelineVersions(id: string | undefined) {
  return useQuery({
    queryKey: pipelineKeys.versions(id),
    queryFn: id
      ? async ({ signal }) =>
          unwrap(
            await rpc.api.pipelines.managed[':id'].versions.$get(
              { param: { id } },
              { init: { signal } }
            )
          )
      : skipToken,
  })
}

export type PipelineChange =
  | { kind: 'create'; input: CreateManagedPipeline }
  | { kind: 'draft'; id: string; input: SavePipelineDraft }
  | { kind: 'publish'; id: string; input: PublishPipeline }
  | { kind: 'restore'; id: string; input: RestorePipelineVersion }
  | { kind: 'archive'; id: string; input: ArchivePipeline }
  | { kind: 'default'; id: string; input: SetDefaultPipeline }

async function changePipeline(change: PipelineChange) {
  const { managed } = rpc.api.pipelines
  if (change.kind === 'create') return unwrap(await managed.$post({ json: change.input }))
  const param = { id: change.id }
  switch (change.kind) {
    case 'draft':
      return unwrap(await managed[':id'].draft.$put({ param, json: change.input }))
    case 'publish':
      return unwrap(await managed[':id'].publish.$post({ param, json: change.input }))
    case 'restore':
      return unwrap(await managed[':id'].restore.$post({ param, json: change.input }))
    case 'archive':
      return unwrap(await managed[':id'].archived.$put({ param, json: change.input }))
    case 'default':
      return unwrap(await managed[':id'].default.$put({ param, json: change.input }))
  }
}

/** Reaches the services, which may charge for it: only on a researcher's click. */
export function useTestPipeline() {
  return useMutation({
    mutationFn: async ({ id, draftRevision }: { id: string; draftRevision: number }) =>
      unwrap(
        await rpc.api.pipelines.managed[':id'].test.$post({
          param: { id },
          json: { draftRevision },
        })
      ),
  })
}

export function useChangePipeline() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: changePipeline,
    // Also what new sessions may choose, whose key is the prefix of the others.
    onSettled: () => queryClient.invalidateQueries({ queryKey: pipelineKeys.all }),
  })
}
