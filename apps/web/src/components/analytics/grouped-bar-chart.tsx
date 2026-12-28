'use client'

import { useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Tooltip,
  XAxis,
  type XAxisTickContentProps,
  YAxis,
} from 'recharts'
import { ChartContainer } from '@/components/ui/chart'
import { ChartTooltip } from './chart-tooltip'
import { CONDITION_CHART_CONFIG, type ConditionSeries } from './conditions'

interface GroupedBarChartProps {
  data: Record<string, string | number | null>[]
  categoryKey: string
  series: readonly ConditionSeries[]
  format: (value: number) => string
  /** Tick labels omit the unit; the card title carries it. */
  axisFormat?: (value: number) => string
  /** Names the statistic in the tooltip title. */
  tooltipSuffix: string
  height?: number
}

/** One y-axis; each experimental condition keeps its fixed CVD-validated `--chart-1..4` color. */
export function GroupedBarChart({
  data,
  categoryKey,
  series,
  format,
  axisFormat = format,
  tooltipSuffix,
  height = 300,
}: GroupedBarChartProps) {
  // It appears where the pointer is and only then follows it: Recharts would fly it from the last spot.
  const [following, setFollowing] = useState(false)

  return (
    <ChartContainer
      config={CONDITION_CHART_CONFIG}
      className="aspect-auto w-full [&_.recharts-surface]:rounded-md [&_.recharts-surface]:focus-visible:ring-3 [&_.recharts-surface]:focus-visible:ring-ring/50"
      style={{ height }}
    >
      <BarChart
        data={data}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
        barGap={2}
        barCategoryGap="22%"
      >
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey={categoryKey}
          tickLine={false}
          axisLine={{ stroke: 'var(--border)' }}
          interval={0}
          height={40}
          tick={StageTick}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={48}
          tickFormatter={axisFormat}
          tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
        />
        <Tooltip
          filterNull={false}
          isAnimationActive={following ? 'auto' : false}
          animationDuration={140}
          animationEasing="ease-out"
          cursor={{ fill: 'var(--muted)', opacity: 0.6 }}
          // An element, not a function: Recharts would mount a new tooltip on every render.
          content={
            <ChartTooltip suffix={tooltipSuffix} format={format} onShownChange={setFollowing} />
          }
        />
        <Legend
          verticalAlign="top"
          align="right"
          iconType="circle"
          iconSize={8}
          wrapperStyle={{ fontSize: 12, paddingBottom: 12 }}
          formatter={(value) => <span className="text-muted-foreground">{value}</span>}
        />
        {series.map((condition) => (
          <Bar
            isAnimationActive={false}
            key={condition.key}
            dataKey={condition.key}
            name={condition.label}
            fill={condition.color}
            radius={[4, 4, 0, 0]}
            maxBarSize={28}
          />
        ))}
      </BarChart>
    </ChartContainer>
  )
}

/** One word per line, so that all six stages fit on a phone and none is skipped. */
function StageTick({ x, y, payload }: XAxisTickContentProps) {
  return (
    <text x={x} y={y} textAnchor="middle" fill="var(--muted-foreground)" fontSize={12}>
      {String(payload.value)
        .split(' ')
        .map((word, index) => (
          <tspan key={word} x={x} dy={index === 0 ? '0.71em' : '1.2em'}>
            {word}
          </tspan>
        ))}
    </text>
  )
}
