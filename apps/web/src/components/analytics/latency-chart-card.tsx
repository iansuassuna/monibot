import type { LatencyMetric } from '@monibot/types'
import { BarChart3 } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia } from '@/components/ui/empty'
import { METRIC_LABELS } from '@/lib/labels'
import type { Statistic } from './analytics-summary'
import { CONDITION_SERIES, type ConditionCell, formatMs, msFormatter } from './conditions'
import { GroupedBarChart } from './grouped-bar-chart'

interface LatencyChartCardProps {
  cells: readonly ConditionCell[]
  metrics: readonly LatencyMetric[]
  statistic: Statistic
}

export function LatencyChartCard({ cells, metrics, statistic }: LatencyChartCardProps) {
  const hasTurns = cells.some(({ data }) => data?.latency)
  const rows = metrics.map((metric) => ({
    stage: METRIC_LABELS[metric],
    ...Object.fromEntries(
      cells.map(({ series, data }) => [
        series.key,
        data?.latency?.[metric]?.[statistic.key] ?? null,
      ])
    ),
  }))

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Latência por etapa do pipeline (ms)</h2>
        </CardTitle>
        <CardDescription className="text-xs">
          {statistic.label} de cada etapa. As etapas não somam o total fim a fim.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-center">
        {hasTurns ? (
          <GroupedBarChart
            data={rows}
            categoryKey="stage"
            series={CONDITION_SERIES}
            format={formatMs}
            axisFormat={msFormatter.format}
            tooltipSuffix={statistic.shortLabel}
            height={376}
          />
        ) : (
          <Empty className="border py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BarChart3 aria-hidden="true" />
              </EmptyMedia>
              <EmptyDescription>Nenhum turno de voz registrado ainda.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </CardContent>
    </Card>
  )
}
