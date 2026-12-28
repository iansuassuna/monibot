import { ChangingValue } from '@/components/domain/changing-value'
import { describeDestinations, modelLabel, type PipelineEntry, summarize } from '@/lib/pipelines'
import { cn } from '@/lib/utils'

/** `id` is the whole name of the model, for whoever needs to tell two alike apart. */
function Row({ label, value, id }: { label: string; value: string; id?: string }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd title={id} className="text-right font-medium">
        <ChangingValue value={value} className="wrap-anywhere" />
      </dd>
    </>
  )
}

interface PipelineDetailsProps {
  pipeline: PipelineEntry
  /** Undefined until the condition is chosen. */
  ragEnabled: boolean | undefined
}

/** What a session would run with. Only the values that differ from the last selection move. */
export function PipelineDetails({ pipeline, ragEnabled }: PipelineDetailsProps) {
  const summary = summarize(pipeline)
  const { llm, embeddings, stt, tts, vad } = summary
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h3 className="min-w-0 font-semibold text-[15px] leading-5 tracking-tight">
          <ChangingValue value={pipeline.name} className="wrap-anywhere" />
        </h3>
        <span className="shrink-0 rounded-sm border bg-card px-1.5 py-0.5 text-muted-foreground text-xs leading-4 tabular-nums">
          <ChangingValue value={`v${pipeline.version}`} />
        </span>
      </div>
      <dl className="mt-2.5 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-2 text-[13px] leading-[18px]">
        <Row
          label="Modelo LLM"
          value={`${modelLabel(llm.model)} · ${llm.service}`}
          id={llm.model}
        />
        <Row
          label="Embeddings"
          value={ragEnabled === false ? 'Inativo · Sem RAG' : modelLabel(embeddings.model)}
          id={embeddings.model}
        />
        <Row label="Serviço de voz" value={[...new Set([stt.service, tts.service])].join(' · ')} />
        <Row label="Detecção de fala" value={vad} />
        <Row
          label="Transcrição (STT)"
          value={`${modelLabel(stt.model)} · ${stt.language}${stt.isLive ? ' · ao vivo' : ''}`}
          id={stt.model}
        />
        <Row label="Síntese (TTS)" value={tts.voice} id={tts.model} />
      </dl>
      <p
        className={cn(
          'mt-3 border-t pt-2.5 text-xs',
          [llm, stt, tts].some(({ isExternal }) => isExternal)
            ? 'text-warning-ink'
            : 'text-muted-foreground'
        )}
      >
        <ChangingValue value={describeDestinations(summary, ragEnabled)} />
      </p>
    </>
  )
}
