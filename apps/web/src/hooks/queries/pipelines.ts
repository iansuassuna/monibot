import { useQuery } from '@tanstack/react-query'
import { rpc, unwrap } from '@/lib/rpc'

export const pipelineKeys = {
  all: ['pipelines'] as const,
}

/**
 * What a session can be created with now. Always asked again when a screen opens: a version may
 * have left the catalog in the meantime. Researchers only.
 */
export function usePipelines() {
  return useQuery({
    queryKey: pipelineKeys.all,
    queryFn: async ({ signal }) => unwrap(await rpc.api.pipelines.$get({}, { init: { signal } })),
    refetchOnMount: 'always',
  })
}
