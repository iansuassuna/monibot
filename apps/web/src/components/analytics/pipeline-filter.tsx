import type { MeasuredPipeline } from '@monibot/types'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { plural } from './analytics-summary'

const ALL = 'all'

interface PipelineFilterProps {
  /** Unset until they load. */
  pipelines: readonly MeasuredPipeline[] | undefined
  /** Unset for every session, the ones without a pipeline included. */
  versionId: string | undefined
  onChange: (versionId: string | undefined) => void
}

/** One entry per version: two versions may run other models, so they are never averaged together. */
export function PipelineFilter({ pipelines, versionId, onChange }: PipelineFilterProps) {
  const selected = pipelines?.find((pipeline) => pipeline.versionId === versionId)
  const unlisted = pipelines ? 'Pipeline sem sessões' : 'Pipeline escolhida'
  return (
    <Select
      value={versionId ?? ALL}
      onValueChange={(value) => onChange(value === ALL ? undefined : value)}
    >
      <SelectTrigger size="sm" aria-label="Pipeline" className="max-w-64 max-sm:w-full">
        <SelectValue>
          <span className="truncate">
            {versionId ? (selected?.name ?? unlisted) : 'Todas as pipelines'}
          </span>
          {selected && <span className="shrink-0">· v{selected.version}</span>}
        </SelectValue>
      </SelectTrigger>
      <SelectContent
        position="popper"
        align="start"
        className="max-w-[min(28rem,calc(100vw-2rem))]"
      >
        <SelectItem value={ALL}>Todas as pipelines</SelectItem>
        {pipelines && pipelines.length > 0 && <SelectSeparator />}
        {pipelines?.map((pipeline) => (
          <SelectItem key={pipeline.versionId} value={pipeline.versionId}>
            {pipeline.name} · v{pipeline.version}
            <span className="shrink-0 text-muted-foreground text-xs tabular-nums">
              {plural(pipeline.sessionCount, 'sessão', 'sessões')}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
