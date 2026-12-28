import { Card } from '@/components/ui/card'
import { plural, type Statistic } from './analytics-summary'
import { ConditionName } from './condition-name'
import { type ConditionCell, formatMs, formatScore } from './conditions'

interface ConditionCardsProps {
  cells: readonly ConditionCell[]
  statistic: Statistic
}

export function ConditionCards({ cells, statistic }: ConditionCardsProps) {
  return (
    <section
      aria-label="Indicadores por condição experimental"
      className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {cells.map(({ series, data }) => (
        <Card key={series.key} className="gap-0 py-0">
          <div className={`h-0.5 w-full ${series.swatchClassName}`} aria-hidden="true" />
          <div className="flex flex-1 flex-col gap-2.5 p-4">
            <div className="flex flex-1 flex-col gap-0.5">
              <h2 className="font-semibold text-sm">
                <ConditionName series={series} />
              </h2>
              <p className="text-muted-foreground text-xs tabular-nums">
                {plural(data?.sessionCount ?? 0, 'sessão', 'sessões')} ·{' '}
                {plural(data?.turnCount ?? 0, 'turno', 'turnos')} ·{' '}
                {plural(data?.discardedTurnCount ?? 0, 'descartado', 'descartados')}
              </p>
            </div>
            <dl className="grid grid-cols-[2fr_3fr] gap-3 border-border border-t pt-2.5">
              <div>
                <dt className="text-muted-foreground text-xs">SUS (Média)</dt>
                <dd className="whitespace-nowrap font-semibold text-2xl tabular-nums">
                  {data?.susScore ? formatScore(data.susScore.mean) : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-xs">E2E ({statistic.shortLabel})</dt>
                <dd className="whitespace-nowrap font-semibold text-2xl tabular-nums">
                  {data?.latency?.totalE2eLatencyMs
                    ? formatMs(data.latency.totalE2eLatencyMs[statistic.key])
                    : '—'}
                </dd>
              </div>
            </dl>
          </div>
        </Card>
      ))}
    </section>
  )
}
