import type { SttMode } from '@monibot/types'
import { useQuery } from '@tanstack/react-query'
import { rpc, unwrap } from '@/lib/rpc'

const REFETCH_INTERVAL_MS = 30_000

/** Sessions of a transcription mode, or of one pipeline version, which has a mode of its own. */
export type AnalyticsFilter = { sttMode: SttMode } | { pipelineVersionId: string }

export const telemetryKeys = {
  all: ['telemetry'] as const,
  analytics: (filter: AnalyticsFilter) => [...telemetryKeys.all, 'analytics', filter] as const,
  pipelines: () => [...telemetryKeys.all, 'pipelines'] as const,
}

export function useAnalytics(filter: AnalyticsFilter) {
  return useQuery({
    queryKey: telemetryKeys.analytics(filter),
    queryFn: async ({ signal }) =>
      unwrap(await rpc.api.telemetry.analytics.$get({ query: filter }, { init: { signal } })),
    refetchInterval: REFETCH_INTERVAL_MS,
  })
}

/** Pipeline versions with sessions, the last one used first. */
export function useMeasuredPipelines() {
  return useQuery({
    queryKey: telemetryKeys.pipelines(),
    queryFn: async ({ signal }) =>
      unwrap(await rpc.api.telemetry.analytics.pipelines.$get({}, { init: { signal } })),
    refetchInterval: REFETCH_INTERVAL_MS,
  })
}
