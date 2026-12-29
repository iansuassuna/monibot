import { AudioLines, BookOpen, Captions, MessageSquareText, Volume2 } from 'lucide-react'
import type { ComponentType, ReactNode } from 'react'
import { ChangingValue } from '@/components/domain/changing-value'
import { EFFORT_LABELS, languageLabel, type PipelineSummary } from '@/lib/pipelines'
import { cn } from '@/lib/utils'

export type StageKey = 'vad' | 'stt' | 'retrieval' | 'llm' | 'tts'

interface Stage {
  key: StageKey
  title: string
  purpose: string
  icon: ComponentType<{ className?: string }>
  model: (summary: PipelineSummary) => string
  details: (summary: PipelineSummary) => string[]
}

export const numberFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })

/** In the order a question goes through them. */
const STAGES: readonly Stage[] = [
  {
    key: 'vad',
    title: 'Detecção de fala',
    purpose: 'Percebe quando o aluno começa e termina de falar.',
    icon: AudioLines,
    model: ({ vad }) => vad,
    details: () => [],
  },
  {
    key: 'stt',
    title: 'Transcrição (STT)',
    purpose: 'Passa a fala para texto.',
    icon: Captions,
    model: ({ stt }) => stt.model,
    details: ({ stt }) => [
      stt.service,
      languageLabel(stt.language),
      ...(stt.isLive ? ['ao vivo, enquanto o aluno fala'] : []),
    ],
  },
  {
    key: 'retrieval',
    title: 'Busca no material',
    purpose: 'Só acontece em sessões com RAG.',
    icon: BookOpen,
    model: ({ embeddings }) => embeddings.model,
    details: ({ embeddings: { service, topK, minScore } }) => [
      service,
      `até ${topK} ${topK === 1 ? 'trecho' : 'trechos'}`,
      `similaridade mínima ${numberFormatter.format(minScore)}`,
    ],
  },
  {
    key: 'llm',
    title: 'Modelo LLM',
    purpose: 'Escreve a resposta.',
    icon: MessageSquareText,
    model: ({ llm }) => llm.model,
    details: ({ llm: { service, provider, temperature, reasoningEffort } }) => [
      service,
      ...(provider ? [`sempre em ${provider}`] : []),
      temperature === null
        ? 'temperatura do serviço'
        : `temperatura ${numberFormatter.format(temperature)}`,
      ...(reasoningEffort
        ? [`raciocínio ${EFFORT_LABELS[reasoningEffort] ?? reasoningEffort}`]
        : []),
    ],
  },
  {
    key: 'tts',
    title: 'Síntese (TTS)',
    purpose: 'Lê a resposta em voz alta.',
    icon: Volume2,
    model: ({ tts }) => tts.model,
    details: ({ tts }) => [tts.service, tts.voice],
  },
]

interface PipelinePathProps {
  summary: PipelineSummary
  /** Fields in place of a stage's values, while it is edited. */
  fields?: Partial<Record<StageKey, ReactNode>>
}

/**
 * What a spoken question goes through until it is answered. The line is dashed at the one stage
 * that not every session has.
 */
export function PipelinePath({ summary, fields }: PipelinePathProps) {
  return (
    <ol aria-label="Caminho de uma fala até a resposta">
      {STAGES.map(({ key, title, purpose, icon: Icon, model, details }, index) => {
        const optional = key === 'retrieval'
        const field = fields?.[key]
        return (
          <li
            key={key}
            className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 pb-5 last:pb-0"
          >
            {index < STAGES.length - 1 && (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute top-8 bottom-0 left-4 border-l',
                  optional && 'border-dashed'
                )}
              />
            )}
            <span
              aria-hidden="true"
              className={cn(
                'flex size-8 items-center justify-center rounded-lg border bg-card text-muted-foreground',
                optional && 'border-dashed'
              )}
            >
              <Icon className="size-4" />
            </span>
            <div className="grid min-w-0 gap-x-6 gap-y-1.5 md:grid-cols-[13rem_minmax(0,1fr)]">
              <div>
                <h3 className="font-medium text-sm leading-5">{title}</h3>
                <p className="text-muted-foreground text-xs">{purpose}</p>
              </div>
              {field ?? (
                <div className="min-w-0 text-[13px] leading-5">
                  <ChangingValue value={model(summary)} className="wrap-anywhere font-medium" />
                  {details(summary).length > 0 && (
                    <ChangingValue
                      value={details(summary).join(' · ')}
                      className="text-muted-foreground text-xs"
                    />
                  )}
                </div>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
