import { LATENCY_METRICS, type MetricSummary } from '@monibot/types'
import { ChevronDown } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { METRIC_LABELS } from '@/lib/labels'
import { latencyStdDev } from './analytics-summary'
import { ConditionName } from './condition-name'
import { type ConditionCell, formatMs, formatScore } from './conditions'

const COLUMNS = ['Média', 'p50', 'p95', 'DP'] as const

/** Every number behind the charts, as text: some bar colors are too faint to rely on alone. */
export function FullStatistics({ cells }: { cells: readonly ConditionCell[] }) {
  return (
    <Collapsible asChild>
      <Card className="gap-0 py-0">
        <h2>
          <CollapsibleTrigger className="group flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left font-medium text-base outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset">
            Estatísticas completas
            <ChevronDown
              className="size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none"
              aria-hidden="true"
            />
          </CollapsibleTrigger>
        </h2>
        <CollapsibleContent>
          <p className="px-4 pb-3 text-muted-foreground text-xs">
            Média, p50, p95 e desvio padrão amostral (DP) de cada métrica. Com um só turno, o DP da
            latência não existe e aparece como “—”.
          </p>
          <Table>
            <TableHeader>
              <TableRow className="h-9 border-t bg-muted/40">
                <TableHead scope="col" className="h-9 px-4">
                  Condição
                </TableHead>
                <TableHead scope="col" className="h-9 px-4">
                  Métrica
                </TableHead>
                {COLUMNS.map((column) => (
                  <TableHead key={column} scope="col" className="h-9 px-4 text-right">
                    {column}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>{cells.flatMap(conditionRows)}</TableBody>
          </Table>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  )
}

interface StatisticsRow {
  metric: string
  summary: MetricSummary | null | undefined
  stdDev: number | null | undefined
  format: (value: number) => string
}

function conditionRows({ series, data }: ConditionCell) {
  const latencyRows = LATENCY_METRICS.map((metric): StatisticsRow => {
    const summary = data?.latency?.[metric]
    return {
      metric: METRIC_LABELS[metric],
      summary,
      stdDev: summary && latencyStdDev(summary, data?.turnCount ?? 0),
      format: formatMs,
    }
  })
  const scoreRow = (metric: string, summary: MetricSummary | null | undefined): StatisticsRow => ({
    metric,
    summary,
    stdDev: summary?.stdDev,
    format: formatScore,
  })
  const rows = [
    ...latencyRows,
    scoreRow('SUS', data?.susScore),
    scoreRow('TAM: utilidade (PU)', data?.tamPerceivedUsefulness),
    scoreRow('TAM: facilidade de uso (PEOU)', data?.tamPerceivedEaseOfUse),
  ]

  return rows.map(({ metric, summary, stdDev, format }, index) => (
    <TableRow key={`${series.key}-${metric}`} className="h-9">
      <TableCell className="px-4 py-0 font-medium">
        {index === 0 ? (
          <ConditionName series={series} />
        ) : (
          <span className="sr-only">{series.label}</span>
        )}
      </TableCell>
      <TableCell className="px-4 py-0">{metric}</TableCell>
      {[summary?.mean, summary?.p50, summary?.p95, stdDev].map((value, column) => (
        <TableCell
          key={COLUMNS[column]}
          className="px-4 py-0 text-right font-mono text-xs tabular-nums"
        >
          {typeof value === 'number' ? format(value) : '—'}
        </TableCell>
      ))}
    </TableRow>
  ))
}
