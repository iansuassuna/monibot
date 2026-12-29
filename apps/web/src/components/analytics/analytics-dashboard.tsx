'use client'

import { latencyMetricsOf, type SttMode } from '@monibot/types'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { useSessionParticipants } from '@/hooks/queries/sessions'
import { useAnalytics, useMeasuredPipelines } from '@/hooks/queries/telemetry'
import { describeError } from '@/lib/errors'
import { analyticsHref, PIPELINE_PARAM } from '@/lib/pipeline-metrics'
import { ApiError } from '@/lib/rpc'
import { describeCallAccounts, plural, STATISTICS, type Statistic } from './analytics-summary'
import { ConditionCards } from './condition-cards'
import { CONDITION_SERIES, type ConditionCell, findCondition } from './conditions'
import { ExportBar } from './export-bar'
import { FullStatistics } from './full-statistics'
import { LatencyChartCard } from './latency-chart-card'
import { LatencyTable } from './latency-table'
import { PipelineFilter } from './pipeline-filter'
import { SusCard, TamCard } from './score-cards'
import { StatisticSelector } from './statistic-selector'
import { SttModeSelector } from './stt-mode-selector'

const timeFormatter = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short' })

export function AnalyticsDashboard() {
  const versionId = useSearchParams().get(PIPELINE_PARAM) || undefined
  const [requestedMode, setRequestedMode] = useState<SttMode>('batch')
  const analytics = useAnalytics(
    versionId ? { pipelineVersionId: versionId } : { sttMode: requestedMode }
  )
  const pipelines = useMeasuredPipelines()
  const participants = useSessionParticipants()
  const [statistic, setStatistic] = useState<Statistic>(STATISTICS[1])

  // The participants query has no interval of its own: without this, the accounts would lag behind
  // the sessions and turns shown beside them.
  const { dataUpdatedAt } = analytics
  const { refetch: refetchParticipants } = participants
  useEffect(() => {
    if (dataUpdatedAt > 0) void refetchParticipants({ cancelRefetch: false })
  }, [dataUpdatedAt, refetchParticipants])

  const cells = analytics.data
    ? CONDITION_SERIES.map((series) => ({
        series,
        data: findCondition(analytics.data.conditions, series),
      }))
    : null

  const sttMode = versionId
    ? (analytics.data?.sttMode ??
      pipelines.data?.find((pipeline) => pipeline.versionId === versionId)?.sttMode ??
      requestedMode)
    : requestedMode
  const metrics = latencyMetricsOf(sttMode)
  const counts = [
    // The accounts are of every session, so beside one pipeline's they would be read as its own.
    versionId ? null : describeCallAccounts(participants.data),
    ...(cells ? describeTotals(cells) : []),
    versionId ? 'os arquivos trazem todas as pipelines' : null,
  ]

  return (
    <>
      <div className="relative flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-semibold text-2xl">Painel científico</h1>
          <p className="text-muted-foreground text-sm">
            Latência do pipeline de voz e escores SUS/TAM nos quatro grupos do desenho RAG × Avatar.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PipelineFilter
            pipelines={pipelines.data}
            versionId={versionId}
            onChange={showPipeline}
          />
          <SttModeSelector
            mode={sttMode}
            onChange={setRequestedMode}
            disabled={versionId !== undefined}
          />
          <StatisticSelector statistic={statistic} onChange={setStatistic} />
        </div>
        {/* Out of the flow, so that a failed refresh does not move the page. */}
        <p
          role="status"
          className="absolute top-full mt-1 text-warning-ink text-xs tabular-nums sm:right-0"
        >
          {analytics.data && analytics.error
            ? `${describeRefreshError(analytics.error)} Dados de ${timeFormatter.format(new Date(analytics.data.generatedAt))}.`
            : pipelines.error
              ? 'Não foi possível atualizar a lista de pipelines.'
              : participants.data &&
                participants.error &&
                'Não foi possível atualizar o número de contas.'}
        </p>
      </div>

      <div className="flex flex-col gap-4">
        <ExportBar counts={counts.filter((count) => count !== null)} />
        {cells ? (
          <>
            <ConditionCards cells={cells} statistic={statistic} />
            <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
              <LatencyChartCard cells={cells} metrics={metrics} statistic={statistic} />
              <div className="flex min-w-0 flex-col gap-4">
                <SusCard cells={cells} />
                <TamCard cells={cells} />
              </div>
            </div>
            <LatencyTable cells={cells} metrics={metrics} statistic={statistic} />
            <FullStatistics cells={cells} metrics={metrics} />
          </>
        ) : analytics.error ? (
          <Alert variant="destructive">{describeError(analytics.error)}</Alert>
        ) : (
          <DashboardSkeleton />
        )}
      </div>
    </>
  )
}

/** In the address, so that the page Pipelines can link to it and a reload keeps it. */
function showPipeline(versionId: string | undefined) {
  window.history.replaceState(null, '', analyticsHref(versionId))
}

/** An expired login needs an action; a server failure may pass by the next refresh. */
function describeRefreshError(error: Error) {
  return error instanceof ApiError && error.status < 500
    ? describeError(error)
    : 'Não foi possível atualizar.'
}

function describeTotals(cells: readonly ConditionCell[]) {
  const total = (key: 'sessionCount' | 'turnCount') =>
    cells.reduce((sum, { data }) => sum + (data?.[key] ?? 0), 0)
  return [
    plural(total('sessionCount'), 'sessão', 'sessões'),
    plural(total('turnCount'), 'turno', 'turnos'),
  ]
}

function DashboardSkeleton() {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {CONDITION_SERIES.map(({ key }) => (
          <Skeleton key={key} className="h-36 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
        <Skeleton className="h-112 rounded-xl" />
        <Skeleton className="h-112 rounded-xl" />
      </div>
      <Skeleton className="h-56 rounded-xl" />
    </>
  )
}
