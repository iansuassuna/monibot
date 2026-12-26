import type { ConditionAnalytics } from '@monibot/types'
import type { ChartConfig } from '@/components/ui/chart'

export interface ConditionSeries {
  key: 'rag-avatar' | 'rag-audio' | 'llm-avatar' | 'llm-audio'
  label: string
  color: string
  swatchClassName: string
  ragEnabled: boolean
  avatarEnabled: boolean
}

/** Fixed design-cell → color mapping; a cell keeps its color whether or not it has data. */
export const CONDITION_SERIES: readonly ConditionSeries[] = [
  {
    key: 'rag-avatar',
    label: 'RAG + Avatar',
    color: 'var(--chart-1)',
    swatchClassName: 'bg-chart-1',
    ragEnabled: true,
    avatarEnabled: true,
  },
  {
    key: 'rag-audio',
    label: 'RAG + Só áudio',
    color: 'var(--chart-2)',
    swatchClassName: 'bg-chart-2',
    ragEnabled: true,
    avatarEnabled: false,
  },
  {
    key: 'llm-avatar',
    label: 'Sem RAG + Avatar',
    color: 'var(--chart-3)',
    swatchClassName: 'bg-chart-3',
    ragEnabled: false,
    avatarEnabled: true,
  },
  {
    key: 'llm-audio',
    label: 'Sem RAG + Só áudio',
    color: 'var(--chart-4)',
    swatchClassName: 'bg-chart-4',
    ragEnabled: false,
    avatarEnabled: false,
  },
]

export const CONDITION_CHART_CONFIG: ChartConfig = {
  'rag-avatar': { label: 'RAG + Avatar', color: 'var(--chart-1)' },
  'rag-audio': { label: 'RAG + Só áudio', color: 'var(--chart-2)' },
  'llm-avatar': { label: 'Sem RAG + Avatar', color: 'var(--chart-3)' },
  'llm-audio': { label: 'Sem RAG + Só áudio', color: 'var(--chart-4)' },
}

export function findCondition(conditions: readonly ConditionAnalytics[], series: ConditionSeries) {
  return conditions.find(
    (condition) =>
      condition.ragEnabled === series.ragEnabled && condition.avatarEnabled === series.avatarEnabled
  )
}

export const msFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
export const scoreFormatter = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 1,
  minimumFractionDigits: 1,
})

export const formatMs = (value: number) => `${msFormatter.format(value)} ms`
export const formatScore = (value: number) => scoreFormatter.format(value)

/** One cell of the design; `data` is undefined only if the API leaves the cell out. */
export interface ConditionCell {
  series: ConditionSeries
  data: ConditionAnalytics | undefined
}
