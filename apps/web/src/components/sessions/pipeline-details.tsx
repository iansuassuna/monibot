import { ChangingValue } from '@/components/domain/changing-value'
import {
  isHostedLlm,
  modelLabel,
  type PipelineEntry,
  serviceLabel,
  ttsLabel,
} from '@/lib/pipelines'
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

/** Where the student's words go, from the provider the server resolved and not from the name. */
function describeData({ config }: PipelineEntry, ragEnabled: boolean | undefined) {
  if (!isHostedLlm(config)) {
    return 'Respostas geradas no Ollama desta instalação, sem provedor externo.'
  }
  const provider = serviceLabel(config.llmProvider)
  if (ragEnabled === false) return `O texto da conversa vai para ${provider}. O áudio não.`
  const material = ragEnabled ? 'os trechos do material' : 'os trechos do material (com RAG)'
  return `O texto da conversa e ${material} vão para ${provider}. O áudio não.`
}

interface PipelineDetailsProps {
  pipeline: PipelineEntry
  /** Undefined until the condition is chosen. */
  ragEnabled: boolean | undefined
}

/** What a session would run with. Only the values that differ from the last selection move. */
export function PipelineDetails({ pipeline, ragEnabled }: PipelineDetailsProps) {
  const { config } = pipeline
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
          value={`${modelLabel(config.llmModel)} · ${serviceLabel(config.llmProvider)}`}
          id={config.llmModel}
        />
        <Row
          label="Embeddings"
          value={ragEnabled === false ? 'Inativo · Sem RAG' : modelLabel(config.embeddingModel)}
          id={config.embeddingModel}
        />
        <Row label="Serviço de voz" value={serviceLabel(config.speechService)} />
        <Row label="Detecção de fala" value={serviceLabel(config.vadModel)} />
        <Row
          label="Transcrição (STT)"
          value={`${modelLabel(config.sttModel)} · ${config.sttLanguage}`}
          id={config.sttModel}
        />
        <Row label="Síntese (TTS)" value={ttsLabel(config.ttsModel)} id={config.ttsModel} />
      </dl>
      <p
        className={cn(
          'mt-3 border-t pt-2.5 text-xs',
          isHostedLlm(config) ? 'text-warning-ink' : 'text-muted-foreground'
        )}
      >
        <ChangingValue value={describeData(pipeline, ragEnabled)} />
      </p>
    </>
  )
}
