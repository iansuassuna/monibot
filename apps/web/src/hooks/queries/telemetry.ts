import type { SttMode } from '@monibot/types'
import { useQuery } from '@tanstack/react-query'
import { rpc, unwrap } from '@/lib/rpc'

export const telemetryKeys = {
  all: ['telemetry'] as const,
  analytics: (sttMode: SttMode) => [...telemetryKeys.all, 'analytics', sttMode] as const,
}

export function useAnalytics(sttMode: SttMode) {
  return useQuery({
    queryKey: telemetryKeys.analytics(sttMode),
    queryFn: async ({ signal }) =>
      unwrap(await rpc.api.telemetry.analytics.$get({ query: { sttMode } }, { init: { signal } })),
    refetchInterval: 30_000,
  })
}
