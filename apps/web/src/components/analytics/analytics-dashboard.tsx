'use client'

import { useEffect, useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useSessionParticipants } from '@/hooks/queries/sessions'
import { useAnalytics } from '@/hooks/queries/telemetry'
import { describeError } from '@/lib/errors'
import { ApiError } from '@/lib/rpc'
import { useThemeStore } from '@/stores/theme-store'
import { describeCallAccounts, plural, STATISTICS, type Statistic } from './analytics-summary'
import { ConditionCards } from './condition-cards'
import { CONDITION_SERIES, type ConditionCell, findCondition } from './conditions'
import { ExportBar } from './export-bar'
import { FullStatistics } from './full-statistics'
import { LatencyChartCard } from './latency-chart-card'
import { LatencyTable } from './latency-table'
import { SusCard, TamCard } from './score-cards'

const timeFormatter = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short' })

export function AnalyticsDashboard() {
  const analytics = useAnalytics()
  const participants = useSessionParticipants()
  const [statistic, setStatistic] = useState<Statistic>(STATISTICS[1])
  // The group copies the colour of the selected item, so it starts over when the theme changes.
  const theme = useThemeStore((s) => s.resolvedTheme)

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

  const counts = [describeCallAccounts(participants.data), ...(cells ? describeTotals(cells) : [])]

  return (
    <>
      <div className="relative flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-semibold text-2xl">Painel científico</h1>
          <p className="text-muted-foreground text-sm">
            Latência do pipeline de voz e escores SUS/TAM nos quatro grupos do desenho RAG × Avatar.
          </p>
        </div>
        <ToggleGroup
          key={theme}
          type="single"
          value={statistic.key}
          onValueChange={(value) => {
            const next = STATISTICS.find(({ key }) => key === value)
            if (next) setStatistic(next)
          }}
          size="sm"
          spacing={1}
          className="border border-border bg-muted p-0.5"
          aria-label="Estatística da latência"
        >
          {STATISTICS.map(({ key, label }) => (
            <ToggleGroupItem
              key={key}
              value={key}
              className="text-muted-foreground data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:ring-1 data-[state=on]:ring-foreground/10"
            >
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {/* Out of the flow, so that a failed refresh does not move the page. */}
        <p
          role="status"
          className="absolute top-full mt-1 text-warning-ink text-xs tabular-nums sm:right-0"
        >
          {analytics.data && analytics.error
            ? `${describeRefreshError(analytics.error)} Dados de ${timeFormatter.format(new Date(analytics.data.generatedAt))}.`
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
              <LatencyChartCard cells={cells} statistic={statistic} />
              <div className="flex min-w-0 flex-col gap-4">
                <SusCard cells={cells} />
                <TamCard cells={cells} />
              </div>
            </div>
            <LatencyTable cells={cells} statistic={statistic} />
            <FullStatistics cells={cells} />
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
