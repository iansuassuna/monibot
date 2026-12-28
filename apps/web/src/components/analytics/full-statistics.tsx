import type { LatencyMetric, MetricSummary } from '@monibot/types'
import { ChevronDown } from 'lucide-react'
import { CollapsibleReveal } from '@/components/domain/collapsible-reveal'
import { Card } from '@/components/ui/card'
import { Collapsible, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { METRIC_LABELS } from '@/lib/labels'
import { sampleStdDev } from './analytics-summary'
import { ConditionName } from './condition-name'
import { type ConditionCell, formatMs, formatScore } from './conditions'

const COLUMNS = ['n', 'Média', 'p50', 'p95', 'DP'] as const

/** Every number behind the charts, as text: some bar colors are too faint to rely on alone. */
interface FullStatisticsProps {
  cells: readonly ConditionCell[]
  metrics: readonly LatencyMetric[]
}

export function FullStatistics({ cells, metrics }: FullStatisticsProps) {
  return (
    <Collapsible asChild>
      <Card className="gap-0 py-0">
        <h2>
          <CollapsibleTrigger className="group flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left font-medium text-base outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset">
            Estatísticas completas
            <ChevronDown
              className="collapsible-trigger-chevron size-4 text-muted-foreground group-data-[state=open]:rotate-180"
              aria-hidden="true"
            />
          </CollapsibleTrigger>
        </h2>
        <CollapsibleReveal>
          <p className="px-4 pb-3 text-muted-foreground text-xs">
            Quantidade (n) de turnos ou de avaliações, média, p50, p95 e desvio padrão amostral (DP)
            de cada métrica. Com um só valor, o DP não existe e aparece como “—”.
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
            <TableBody>{cells.flatMap((cell) => conditionRows(cell, metrics))}</TableBody>
          </Table>
        </CollapsibleReveal>
      </Card>
    </Collapsible>
  )
}

interface StatisticsRow {
  metric: string
  summary: MetricSummary | null | undefined
  /** Turns behind a latency, evaluations behind a score. */
  count: number | undefined
  format: (value: number) => string
}

function conditionRows({ series, data }: ConditionCell, metrics: readonly LatencyMetric[]) {
  const latencyRows = metrics.map((metric): StatisticsRow => {
    const summary = data?.latency?.[metric]
    return {
      metric: METRIC_LABELS[metric],
      summary,
      count: metric === 'sttFirstPartialMs' ? data?.firstPartialCount : data?.turnCount,
      format: formatMs,
    }
  })
  const scoreRow = (metric: string, summary: MetricSummary | null | undefined): StatisticsRow => ({
    metric,
    summary,
    count: data?.evaluationCount,
    format: formatScore,
  })
  const rows = [
    ...latencyRows,
    scoreRow('SUS', data?.susScore),
    scoreRow('TAM: utilidade (PU)', data?.tamPerceivedUsefulness),
    scoreRow('TAM: facilidade de uso (PEOU)', data?.tamPerceivedEaseOfUse),
  ]

  return rows.map(({ metric, summary, count, format }, index) => (
    <TableRow key={`${series.key}-${metric}`} className="h-9">
      <TableCell className="px-4 py-0 font-medium">
        {index === 0 ? (
          <ConditionName series={series} />
        ) : (
          <span className="sr-only">{series.label}</span>
        )}
      </TableCell>
      <TableCell className="px-4 py-0">{metric}</TableCell>
      <TableCell className="px-4 py-0 text-right font-mono text-xs tabular-nums">
        {count ?? '—'}
      </TableCell>
      {[
        summary?.mean,
        summary?.p50,
        summary?.p95,
        summary && sampleStdDev(summary, count ?? 0),
      ].map((value, column) => (
        <TableCell
          key={COLUMNS[column + 1]}
          className="px-4 py-0 text-right font-mono text-xs tabular-nums"
        >
          {typeof value === 'number' ? format(value) : '—'}
        </TableCell>
      ))}
    </TableRow>
  ))
}
