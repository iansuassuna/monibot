import type { ReactNode } from 'react'
import { ChangingValue } from '@/components/domain/changing-value'
import {
  isHostedLlm,
  languageLabel,
  type PipelineEntry,
  serviceLabel,
  voiceOf,
} from '@/lib/pipelines'

function Row({ label, value, detail }: { label: string; value: ReactNode; detail?: ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-baseline gap-3 py-1.5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-right text-xs">
        {value}
        {detail}
      </dd>
    </div>
  )
}

const Model = ({ id }: { id: string }) => (
  <ChangingValue value={id} className="wrap-anywhere font-mono" />
)
const Detail = ({ text }: { text: string }) => (
  <ChangingValue value={text} className="text-muted-foreground" />
)

/** Where the student's words go, from the provider the server resolved and not from the name. */
function describeData({ config }: PipelineEntry, ragEnabled: boolean | undefined) {
  if (!isHostedLlm(config)) {
    return 'As respostas são geradas no Ollama desta instalação. Nada vai para um provedor externo de LLM.'
  }
  const material =
    ragEnabled === false
      ? ''
      : ragEnabled
        ? ', com os trechos recuperados do material'
        : ' e, com RAG, os trechos recuperados do material'
  return `O texto da conversa${material} vai para ${config.llmProvider}. O áudio não é enviado a esse provedor.`
}

interface PipelineDetailsProps {
  pipeline: PipelineEntry
  /** Undefined until the condition is chosen. */
  ragEnabled: boolean | undefined
}

/** What a session would run with. Only the values that differ from the last selection move. */
export function PipelineDetails({ pipeline, ragEnabled }: PipelineDetailsProps) {
  const { config } = pipeline
  const voice = voiceOf(config.ttsModel)
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="min-w-0 font-medium text-sm">
          <ChangingValue value={pipeline.name} className="wrap-anywhere" />
        </h3>
        <ChangingValue
          value={`v${pipeline.version}`}
          className="shrink-0 text-muted-foreground text-xs tabular-nums"
        />
      </div>
      <dl className="mt-1.5 divide-y divide-border">
        <Row
          label="Modelo LLM"
          value={<Model id={config.llmModel} />}
          detail={<Detail text={serviceLabel(config.llmProvider)} />}
        />
        <Row
          label="Embeddings"
          value={<Model id={config.embeddingModel} />}
          detail={ragEnabled === false && <Detail text="Sem uso nesta sessão (Sem RAG)" />}
        />
        <Row
          label="Serviço de voz"
          value={<ChangingValue value={serviceLabel(config.speechService)} />}
        />
        <Row
          label="Detecção de fala"
          value={<ChangingValue value={serviceLabel(config.vadModel)} />}
        />
        <Row
          label="Transcrição (STT)"
          value={<Model id={config.sttModel} />}
          detail={<Detail text={languageLabel(config.sttLanguage)} />}
        />
        <Row
          label="Síntese (TTS)"
          value={<Model id={config.ttsModel} />}
          detail={
            <Detail
              text={voice ? `Voz ${voice.voice}, ${voice.language}` : 'Voz e idioma não informados'}
            />
          }
        />
      </dl>
      <p className="mt-2 text-muted-foreground text-xs">
        <ChangingValue value={describeData(pipeline, ragEnabled)} />
      </p>
    </>
  )
}
