import type { LatencyMetric } from '@monibot/types'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { METRIC_LABELS } from '@/lib/labels'
import { cn } from '@/lib/utils'
import type { Statistic } from './analytics-summary'
import { ConditionName } from './condition-name'
import { type ConditionCell, msFormatter } from './conditions'

interface LatencyTableProps {
  cells: readonly ConditionCell[]
  metrics: readonly LatencyMetric[]
  statistic: Statistic
}

const formatCell = (value: number | undefined) =>
  value === undefined ? '—' : msFormatter.format(value)

export function LatencyTable({ cells, metrics, statistic }: LatencyTableProps) {
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="py-3">
        <CardTitle>
          <h2>Latência por condição: {statistic.label}, em ms</h2>
        </CardTitle>
      </CardHeader>
      <Table>
        <TableHeader>
          <TableRow className="h-9 border-t bg-muted/40">
            <TableHead scope="col" className="h-9 px-4">
              Condição
            </TableHead>
            {metrics.map((metric) => (
              <TableHead key={metric} scope="col" className="h-9 px-4 text-right">
                {METRIC_LABELS[metric]}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {cells.map(({ series, data }) => {
            // Without RAG there is no search, so the 0 is a definition and not a measurement.
            const isZeroByDefinition = (metric: LatencyMetric) =>
              metric === 'ragLatencyMs' && !series.ragEnabled
            return (
              <TableRow key={series.key} className="h-9">
                <TableCell className="px-4 py-0 font-medium">
                  <ConditionName series={series} />
                </TableCell>
                {metrics.map((metric) => (
                  <TableCell
                    key={metric}
                    className={cn(
                      'px-4 py-0 text-right font-mono text-xs tabular-nums',
                      metric === 'totalE2eLatencyMs' && 'font-semibold',
                      isZeroByDefinition(metric) && 'text-muted-foreground'
                    )}
                  >
                    {formatCell(data?.latency?.[metric]?.[statistic.key])}
                  </TableCell>
                ))}
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </Card>
  )
}
