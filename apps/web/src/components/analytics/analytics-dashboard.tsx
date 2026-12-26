'use client'

import { LATENCY_METRICS, type MetricSummary } from '@monibot/types'
import { BarChart3, Download } from 'lucide-react'
import { useState } from 'react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { evaluationExportHref } from '@/hooks/queries/evaluations'
import { useAnalytics } from '@/hooks/queries/telemetry'
import { describeError } from '@/lib/errors'
import { METRIC_LABELS } from '@/lib/labels'
import { CONDITION_SERIES, findCondition, msFormatter, scoreFormatter } from './conditions'
import { GroupedBarChart } from './grouped-bar-chart'

const STATISTICS = [
  { key: 'mean', label: 'Média' },
  { key: 'p50', label: 'Mediana (p50)' },
  { key: 'p95', label: 'p95' },
] as const satisfies readonly { key: keyof MetricSummary; label: string }[]

type Statistic = (typeof STATISTICS)[number]['key']

const formatMs = (value: number) => `${msFormatter.format(value)} ms`
const formatScore = (value: number) => scoreFormatter.format(value)
const formatMsAxis = (value: number) => msFormatter.format(value)
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

const EXPORTS = [
  {
    label: 'Avaliações (CSV)',
    href: evaluationExportHref({ dataset: 'evaluations', format: 'csv' }),
  },
  {
    label: 'Interações (CSV)',
    href: evaluationExportHref({ dataset: 'interactions', format: 'csv' }),
  },
  {
    label: 'Interações (JSON)',
    href: evaluationExportHref({ dataset: 'interactions', format: 'json' }),
  },
  {
    label: 'Descartados (CSV)',
    href: evaluationExportHref({ dataset: 'discarded-turns', format: 'csv' }),
  },
  {
    label: 'Participantes (CSV)',
    href: evaluationExportHref({ dataset: 'participants', format: 'csv' }),
  },
] as const

export function AnalyticsDashboard() {
  const analytics = useAnalytics()
  const [statistic, setStatistic] = useState<Statistic>('mean')

  if (analytics.isPending) return <Skeleton className="h-[36rem] w-full" />
  if (analytics.error) return <Alert variant="destructive">{describeError(analytics.error)}</Alert>

  const { conditions } = analytics.data
  const cells = CONDITION_SERIES.map((series) => ({
    series,
    data: findCondition(conditions, series),
  }))

  const totalSessions = cells.reduce((sum, { data }) => sum + (data?.sessionCount ?? 0), 0)
  const totalTurns = cells.reduce((sum, { data }) => sum + (data?.turnCount ?? 0), 0)

  const latencyData = LATENCY_METRICS.map((metric) => {
    const row: Record<string, string | number | null> = { stage: METRIC_LABELS[metric] }
    for (const { series, data } of cells)
      row[series.key] = data?.latency?.[metric][statistic] ?? null
    return row
  })

  const susData = [
    Object.fromEntries([
      ['construct', 'SUS'],
      ...cells.map(({ series, data }) => [series.key, data?.susScore?.mean ?? null]),
    ]),
  ]
  const tamData = [
    Object.fromEntries([
      ['construct', 'Utilidade percebida'],
      ...cells.map(({ series, data }) => [series.key, data?.tamPerceivedUsefulness?.mean ?? null]),
    ]),
    Object.fromEntries([
      ['construct', 'Facilidade de uso'],
      ...cells.map(({ series, data }) => [series.key, data?.tamPerceivedEaseOfUse?.mean ?? null]),
    ]),
  ]

  const hasTurns = cells.some(({ data }) => (data?.turnCount ?? 0) > 0)
  const hasEvaluations = cells.some(({ data }) => data?.susScore)
  const activeStatLabel = STATISTICS.find((s) => s.key === statistic)?.label ?? 'Média'

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <ToggleGroup
            type="single"
            value={statistic}
            onValueChange={(value) => {
              if (value) setStatistic(value as Statistic)
            }}
            variant="outline"
            size="sm"
            aria-label="Agregação estatística de latência"
          >
            {STATISTICS.map((option) => (
              <ToggleGroupItem key={option.key} value={option.key}>
                {option.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <span className="font-mono text-muted-foreground text-xs tabular-nums">
            {plural(totalSessions, 'sessão', 'sessões')} · {plural(totalTurns, 'turno', 'turnos')}
          </span>
        </div>

        <ButtonGroup className="flex-wrap">
          {EXPORTS.map((item) => (
            <Button key={item.href} asChild variant="outline" size="sm" className="text-xs">
              <a href={item.href} download>
                <Download className="size-3.5" aria-hidden="true" />
                {item.label}
              </a>
            </Button>
          ))}
        </ButtonGroup>
      </div>

      <section
        aria-label="Indicadores por condição experimental"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {cells.map(({ series, data }) => (
          <Card key={series.key} className="gap-0 overflow-hidden py-0">
            <div className={`h-0.5 w-full ${series.swatchClassName}`} aria-hidden="true" />
            <div className="flex flex-col gap-2.5 p-4">
              <div className="flex flex-col gap-0.5">
                <div className="inline-flex items-center gap-2 whitespace-nowrap font-semibold text-foreground text-sm">
                  <span
                    className={`size-2 shrink-0 rounded-full ${series.swatchClassName}`}
                    aria-hidden="true"
                  />
                  {series.label}
                </div>
                <p className="whitespace-nowrap font-mono text-[11px] text-muted-foreground tabular-nums">
                  {plural(data?.sessionCount ?? 0, 'sessão', 'sessões')} ·{' '}
                  {plural(data?.turnCount ?? 0, 'turno', 'turnos')} ·{' '}
                  {plural(data?.discardedTurnCount ?? 0, 'descartado', 'descartados')}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 border-border border-t pt-2.5">
                <div>
                  <p className="text-[11px] text-muted-foreground">SUS</p>
                  <p className="font-semibold text-xl tabular-nums">
                    {data?.susScore ? formatScore(data.susScore.mean) : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">E2E ({activeStatLabel})</p>
                  <p className="font-semibold text-xl tabular-nums">
                    {data?.latency ? formatMs(data.latency.totalE2eLatencyMs[statistic]) : '—'}
                  </p>
                </div>
              </div>
            </div>
          </Card>
        ))}
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Latência por etapa do pipeline</CardTitle>
          <CardDescription>
            STT → RAG → LLM → TTS e total fim a fim, por condição experimental.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {hasTurns ? (
            <GroupedBarChart
              data={latencyData}
              categoryKey="stage"
              series={CONDITION_SERIES}
              format={formatMs}
              axisFormat={formatMsAxis}
              yLabel="ms"
              height={340}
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

      <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">SUS</CardTitle>
            <CardDescription>Média do escore (0–100).</CardDescription>
          </CardHeader>
          <CardContent>
            {hasEvaluations ? (
              <GroupedBarChart
                data={susData}
                categoryKey="construct"
                series={CONDITION_SERIES}
                format={formatScore}
                yDomain={[0, 100]}
                yLabel="escore"
              />
            ) : (
              <Empty className="border py-12">
                <EmptyHeader>
                  <EmptyDescription>Sem avaliações ainda.</EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">TAM</CardTitle>
            <CardDescription>Média por construto (escala Likert 1–5).</CardDescription>
          </CardHeader>
          <CardContent>
            {hasEvaluations ? (
              <GroupedBarChart
                data={tamData}
                categoryKey="construct"
                series={CONDITION_SERIES}
                format={formatScore}
                yDomain={[1, 5]}
                yLabel="Likert"
              />
            ) : (
              <Empty className="border py-12">
                <EmptyHeader>
                  <EmptyDescription>Sem avaliações ainda.</EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Tabela completa</CardTitle>
          <CardDescription>
            Média, p50, p95 e desvio padrão amostral de cada métrica.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead>Condição</TableHead>
                <TableHead>Métrica</TableHead>
                <TableHead className="text-right">Média</TableHead>
                <TableHead className="text-right">p50</TableHead>
                <TableHead className="text-right">p95</TableHead>
                <TableHead className="text-right">DP</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cells.flatMap(({ series, data }) => {
                const rows: {
                  metric: string
                  summary: MetricSummary | null | undefined
                  format: (v: number) => string
                }[] = [
                  ...LATENCY_METRICS.map((metric) => ({
                    metric: METRIC_LABELS[metric],
                    summary: data?.latency?.[metric],
                    format: formatMs,
                  })),
                  { metric: 'SUS', summary: data?.susScore, format: formatScore },
                  {
                    metric: 'TAM — Utilidade',
                    summary: data?.tamPerceivedUsefulness,
                    format: formatScore,
                  },
                  {
                    metric: 'TAM — Facilidade',
                    summary: data?.tamPerceivedEaseOfUse,
                    format: formatScore,
                  },
                ]
                return rows.map((row, index) => (
                  <TableRow key={`${series.key}-${row.metric}`} className="h-9">
                    <TableCell className="font-medium">
                      {index === 0 ? (
                        <span className="inline-flex items-center gap-2">
                          <span
                            className={`size-2 shrink-0 rounded-full ${series.swatchClassName}`}
                            aria-hidden="true"
                          />
                          {series.label}
                        </span>
                      ) : (
                        ''
                      )}
                    </TableCell>
                    <TableCell>{row.metric}</TableCell>
                    {(['mean', 'p50', 'p95', 'stdDev'] as const).map((stat) => (
                      <TableCell key={stat} className="text-right font-mono text-xs tabular-nums">
                        {row.summary ? row.format(row.summary[stat]) : '—'}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
