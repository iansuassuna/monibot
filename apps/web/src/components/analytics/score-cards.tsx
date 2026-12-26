import type { ConditionAnalytics } from '@monibot/types'
import { Fragment } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader } from '@/components/ui/empty'
import { cn } from '@/lib/utils'
import { scalePercent } from './analytics-summary'
import { ConditionName } from './condition-name'
import { type ConditionCell, type ConditionSeries, formatScore } from './conditions'

type Scale = readonly [min: number, max: number]

const SUS_SCALE: Scale = [0, 100]
const TAM_SCALE: Scale = [1, 5]

/** Average SUS score across published studies: a reference, not a pass mark. */
const SUS_REFERENCE = 68

interface ScoreCardProps {
  cells: readonly ConditionCell[]
}

/** Always the mean: the statistic switch is about latency. */
export function SusCard({ cells }: ScoreCardProps) {
  const hasScores = cells.some(({ data }) => data?.susScore)
  return (
    <Card className="grow">
      <CardHeader>
        <CardTitle>
          <h2>SUS (0–100) · Média</h2>
        </CardTitle>
        <CardDescription className="flex items-center gap-2 text-xs">
          <span className="h-3 border-foreground border-l border-dashed" aria-hidden="true" />
          Média de referência: {SUS_REFERENCE}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {hasScores ? (
          <div className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-x-3 text-xs">
            <EvaluationCountHeading className="col-start-4" />
            {cells.map(({ series, data }) => (
              <Fragment key={series.key}>
                <ConditionName series={series} />
                <ScoreBar
                  value={data?.susScore?.mean}
                  scale={SUS_SCALE}
                  series={series}
                  reference={SUS_REFERENCE}
                />
                <ScoreValue value={data?.susScore?.mean} />
                <EvaluationCount count={data?.evaluationCount} />
              </Fragment>
            ))}
            <ScaleAxis scale={SUS_SCALE} reference={SUS_REFERENCE} />
          </div>
        ) : (
          <NoEvaluations />
        )}
      </CardContent>
    </Card>
  )
}

const TAM_CONSTRUCTS = [
  { key: 'tamPerceivedUsefulness', abbreviation: 'PU', name: 'utilidade percebida' },
  { key: 'tamPerceivedEaseOfUse', abbreviation: 'PEOU', name: 'facilidade de uso percebida' },
] as const satisfies readonly {
  key: keyof ConditionAnalytics
  abbreviation: string
  name: string
}[]

/** Always the mean: the statistic switch is about latency. */
export function TamCard({ cells }: ScoreCardProps) {
  const hasScores = cells.some(({ data }) => TAM_CONSTRUCTS.some(({ key }) => data?.[key]))
  return (
    <Card className="grow">
      <CardHeader>
        <CardTitle>
          <h2>TAM (1–5) · Média</h2>
        </CardTitle>
        <CardDescription className="text-xs">
          {TAM_CONSTRUCTS.map(({ abbreviation, name }) => `${abbreviation}: ${name}`).join(' · ')}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {hasScores ? (
          <div className="grid grid-cols-[auto_auto_1fr_auto_auto] items-center gap-x-3 text-xs">
            <EvaluationCountHeading className="col-start-5" />
            {cells.map(({ series, data }) => (
              <Fragment key={series.key}>
                {TAM_CONSTRUCTS.map(({ key, abbreviation }, index) => (
                  <Fragment key={key}>
                    {index === 0 ? <ConditionName series={series} /> : <span />}
                    <span className="text-muted-foreground">{abbreviation}</span>
                    <ScoreBar
                      value={data?.[key]?.mean}
                      scale={TAM_SCALE}
                      series={series}
                      outlined={index === 1}
                    />
                    <ScoreValue value={data?.[key]?.mean} />
                    {index === 0 ? <EvaluationCount count={data?.evaluationCount} /> : <span />}
                  </Fragment>
                ))}
              </Fragment>
            ))}
            <span />
            <ScaleAxis scale={TAM_SCALE} />
          </div>
        ) : (
          <NoEvaluations />
        )}
      </CardContent>
    </Card>
  )
}

interface ScoreBarProps {
  value: number | undefined
  scale: Scale
  series: ConditionSeries
  reference?: number
  /** Tells the second construct apart by shape, not only by its label. */
  outlined?: boolean
}

function ScoreBar({ value, scale, series, reference, outlined = false }: ScoreBarProps) {
  return (
    <div className="relative py-1.5" aria-hidden="true">
      <div className="h-2 rounded-r-sm bg-muted">
        {value !== undefined && (
          <div
            data-slot="score-bar"
            className={cn(
              'h-full rounded-r-sm',
              outlined ? 'ring-2 ring-current ring-inset' : series.swatchClassName
            )}
            style={{
              width: `${scalePercent(value, scale)}%`,
              color: series.color,
            }}
          />
        )}
      </div>
      {reference !== undefined && (
        <div
          data-slot="score-reference"
          className="absolute inset-y-0 border-foreground border-l border-dashed"
          style={{ left: `${scalePercent(reference, scale)}%` }}
        />
      )}
    </div>
  )
}

function ScoreValue({ value }: { value: number | undefined }) {
  return (
    <span className="text-right font-medium font-mono tabular-nums">
      {value === undefined ? '—' : formatScore(value)}
    </span>
  )
}

function EvaluationCountHeading({ className }: { className: string }) {
  return (
    <span
      className={cn('text-right font-mono text-muted-foreground', className)}
      title="Quantidade de avaliações"
      aria-hidden="true"
    >
      n
    </span>
  )
}

/** How many evaluations the mean comes from. */
function EvaluationCount({ count }: { count: number | undefined }) {
  return (
    <span className="whitespace-nowrap text-right font-mono text-muted-foreground tabular-nums">
      <span className="sr-only">n = </span>
      {count ?? '—'}
    </span>
  )
}

function ScaleAxis({ scale, reference }: { scale: Scale; reference?: number }) {
  const [min, max] = scale
  return (
    <>
      <span />
      <div
        className="relative flex justify-between font-mono text-muted-foreground tabular-nums"
        aria-hidden="true"
      >
        <span>{min}</span>
        {reference !== undefined && (
          <span
            className="absolute -translate-x-1/2"
            style={{ left: `${scalePercent(reference, scale)}%` }}
          >
            {reference}
          </span>
        )}
        <span>{max}</span>
      </div>
      <span />
      <span />
    </>
  )
}

function NoEvaluations() {
  return (
    <Empty className="border py-8">
      <EmptyHeader>
        <EmptyDescription>Sem avaliações ainda.</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
