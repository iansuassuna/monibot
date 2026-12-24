import type { CreateUserEvaluation, EvaluationExportQuery } from '@monibot/types'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { rpc, unwrap } from '@/lib/rpc'
import { telemetryKeys } from './telemetry'

export const evaluationKeys = {
  all: ['evaluations'] as const,
  questionnaire: (sessionId: string) =>
    [...evaluationKeys.all, 'questionnaire', sessionId] as const,
}

/** What the session's questionnaire asks. */
export function useQuestionnaire(sessionId: string) {
  return useQuery({
    queryKey: evaluationKeys.questionnaire(sessionId),
    queryFn: async ({ signal }) =>
      unwrap(
        await rpc.api.evaluations.questionnaire[':id'].$get(
          { param: { id: sessionId } },
          { init: { signal } }
        )
      ),
  })
}

export function useCreateEvaluation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: CreateUserEvaluation) =>
      unwrap(await rpc.api.evaluations.$post({ json: input })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: telemetryKeys.analytics() }),
  })
}

/** Same-origin download URL for a dataset export (served as an attachment by the API). */
export function evaluationExportHref(query: EvaluationExportQuery): string {
  const url = rpc.api.evaluations.export.$url({ query })
  return `${url.pathname}${url.search}`
}
