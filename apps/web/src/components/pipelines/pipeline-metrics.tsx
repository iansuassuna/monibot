import Link from 'next/link'
import { ConditionName } from '@/components/analytics/condition-name'
import {
  CONDITION_SERIES,
  findCondition,
  formatMs,
  formatScore,
} from '@/components/analytics/conditions'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useAnalytics } from '@/hooks/queries/telemetry'
import { describeError } from '@/lib/errors'
import { analyticsHref } from '@/lib/pipeline-metrics'

const COLUMNS = ['Sessões', 'Turnos', 'Descartados', 'E2E (p50)', 'SUS (média)'] as const

interface PipelineMetricsProps {
  versionId: string
  version: number
}

/** What was measured in the sessions of one version, by condition: RAG adds a search to the time. */
export function PipelineMetrics({ versionId, version }: PipelineMetricsProps) {
  const { data, error } = useAnalytics({ pipelineVersionId: versionId })
  const isUnused = data?.conditions.every(({ sessionCount }) => sessionCount === 0)
  return (
    <section aria-labelledby="pipeline-metrics" className="flex flex-col gap-2 border-t pt-4">
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
        <h3 id="pipeline-metrics" className="font-medium text-sm">
          Métricas da versão {version}
        </h3>
        {data && !isUnused && (
          <Button asChild size="sm" variant="outline">
            <Link href={analyticsHref(versionId)}>Ver todas as métricas</Link>
          </Button>
        )}
      </div>
      {!data ? (
        error ? (
          <p role="alert" className="text-destructive text-xs">
            Não foi possível carregar as métricas. {describeError(error)}
          </p>
        ) : (
          <Skeleton className="h-45" />
        )
      ) : isUnused ? (
        <p className="text-muted-foreground text-xs">Nenhuma sessão usou esta versão ainda.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="h-9">
              <TableHead scope="col" className="h-9 pl-0">
                Condição
              </TableHead>
              {COLUMNS.map((column) => (
                <TableHead key={column} scope="col" className="h-9 text-right last:pr-0">
                  {column}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {CONDITION_SERIES.map((series) => {
              const cell = findCondition(data.conditions, series)
              const total = cell?.latency?.totalE2eLatencyMs
              const values = [
                cell?.sessionCount ?? '—',
                cell?.turnCount ?? '—',
                cell?.discardedTurnCount ?? '—',
                total ? formatMs(total.p50) : '—',
                cell?.susScore ? formatScore(cell.susScore.mean) : '—',
              ]
              return (
                <TableRow key={series.key} className="h-9">
                  <TableCell className="py-0 pl-0 font-medium">
                    <ConditionName series={series} />
                  </TableCell>
                  {COLUMNS.map((column, index) => (
                    <TableCell
                      key={column}
                      className="py-0 text-right font-mono text-xs tabular-nums last:pr-0"
                    >
                      {values[index]}
                    </TableCell>
                  ))}
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
    </section>
  )
}
