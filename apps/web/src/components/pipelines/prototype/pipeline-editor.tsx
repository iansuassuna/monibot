'use client'

import type { PipelineConfig } from '@monibot/types'
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { serviceLabel, voiceOf } from '@/lib/pipelines'
import { EMBEDDING_OPTIONS, LLM_OPTIONS, STT_OPTIONS, TTS_OPTIONS } from './demo-pipelines'
import { numberFormatter, PipelinePath, type StageKey } from './pipeline-path'

const NAME_MAX_LENGTH = 80

const NUMBER_FIELDS = {
  retrievalTopK: { label: 'Trechos', min: 1, max: 20, step: 1 },
  retrievalMinScore: { label: 'Similaridade mínima', min: 0, max: 1, step: 0.05 },
  temperature: { label: 'Temperatura', min: 0, max: 2, step: 0.1 },
} as const
type NumberField = keyof typeof NUMBER_FIELDS

/** Kept as typed, so that clearing a number does not turn it into 0. */
type NumberTexts = Record<NumberField, string>

function numberProblem(field: NumberField, text: string): string | undefined {
  const { min, max, step } = NUMBER_FIELDS[field]
  const value = Number(text)
  if (text.trim() === '' || Number.isNaN(value) || value < min || value > max) {
    return `De ${min} a ${max}.`
  }
  return step === 1 && !Number.isInteger(value) ? 'Use um número inteiro.' : undefined
}

function Field({
  id,
  label,
  before,
  error,
  children,
}: {
  id: string
  label: string
  /** What the version being edited has, when this differs from it. */
  before: string | undefined
  error?: string
  children: ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Label htmlFor={id} className="text-muted-foreground text-xs">
        {label}
      </Label>
      {children}
      {/* Always one line high: a changed field must not push the next ones. */}
      <p
        id={`${id}-hint`}
        className={`min-h-4 truncate text-xs ${error ? 'text-destructive' : 'text-muted-foreground'}`}
        title={before}
      >
        {error ?? (before !== undefined && `Antes: ${before}`)}
      </p>
    </div>
  )
}

interface PipelineEditorProps {
  /** What the fields start with and the changes are counted from. */
  initial: { name: string; config: PipelineConfig }
  /** The version being edited, or undefined for a new pipeline. */
  version: number | undefined
  onSave: (name: string, config: PipelineConfig) => void
  onCancel: () => void
  onDirtyChange: (dirty: boolean) => void
}

/** The pipeline's own path with fields in place of the values. */
export function PipelineEditor({
  initial,
  version,
  onSave,
  onCancel,
  onDirtyChange,
}: PipelineEditorProps) {
  const id = useId()
  const nameRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(initial.name)
  const [config, setConfig] = useState(initial.config)
  const [numbers, setNumbers] = useState<NumberTexts>({
    retrievalTopK: String(initial.config.retrievalTopK),
    retrievalMinScore: String(initial.config.retrievalMinScore),
    temperature: String(initial.config.temperature),
  })
  const [submitted, setSubmitted] = useState(false)
  const isNew = version === undefined

  useEffect(() => nameRef.current?.focus(), [])

  const next: PipelineConfig = {
    ...config,
    retrievalTopK: Number(numbers.retrievalTopK),
    retrievalMinScore: Number(numbers.retrievalMinScore),
    temperature: Number(numbers.temperature),
  }
  const changed = (Object.keys(next) as (keyof PipelineConfig)[]).filter(
    (key) => next[key] !== initial.config[key] && key !== 'llmProvider'
  )
  const changes = changed.length + (name.trim() !== initial.name ? 1 : 0)
  const nameProblem = name.trim() === '' ? 'Informe um nome.' : undefined
  const invalidNumber = (Object.keys(NUMBER_FIELDS) as NumberField[]).find((field) =>
    numberProblem(field, numbers[field])
  )

  const reportDirty = () => onDirtyChange(true)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (nameProblem) return nameRef.current?.focus()
    if (invalidNumber) return document.getElementById(`${id}-${invalidNumber}`)?.focus()
    onSave(name.trim(), next)
  }

  const beforeOf = (key: keyof PipelineConfig) =>
    !isNew && changed.includes(key)
      ? typeof initial.config[key] === 'number'
        ? numberFormatter.format(initial.config[key])
        : String(initial.config[key])
      : undefined

  const modelField = (
    key: 'sttModel' | 'embeddingModel' | 'ttsModel',
    label: string,
    options: readonly string[],
    textOf: (option: string) => string = (option) => option
  ) => (
    <Field id={`${id}-${key}`} label={label} before={beforeOf(key)}>
      <Select
        value={config[key]}
        onValueChange={(value) => {
          setConfig({ ...config, [key]: value })
          reportDirty()
        }}
      >
        <SelectTrigger id={`${id}-${key}`} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          {/* The current model stays an option, even one that the examples do not have. */}
          {[...new Set([initial.config[key], ...options])].map((option) => (
            <SelectItem key={option} value={option}>
              {textOf(option)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )

  const numberField = (field: NumberField) => {
    const { label, min, max, step } = NUMBER_FIELDS[field]
    const error = numberProblem(field, numbers[field])
    return (
      <Field id={`${id}-${field}`} label={label} before={beforeOf(field)} error={error}>
        <Input
          id={`${id}-${field}`}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={numbers[field]}
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-${field}-hint`}
          className="h-8 font-mono tabular-nums"
          onChange={(event) => {
            setNumbers({ ...numbers, [field]: event.target.value })
            reportDirty()
          }}
        />
      </Field>
    )
  }

  const llms = LLM_OPTIONS.some(({ model }) => model === initial.config.llmModel)
    ? LLM_OPTIONS
    : [{ provider: initial.config.llmProvider, model: initial.config.llmModel }, ...LLM_OPTIONS]

  const fields: Partial<Record<StageKey, ReactNode>> = {
    stt: modelField('sttModel', 'Modelo', STT_OPTIONS),
    retrieval: (
      <div className="flex flex-col gap-1.5">
        {modelField('embeddingModel', 'Modelo de embeddings', EMBEDDING_OPTIONS)}
        {config.embeddingModel !== initial.config.embeddingModel && (
          <p className="text-warning-ink text-xs">
            Outro modelo de embeddings exige indexar todo o material de novo.
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          {numberField('retrievalTopK')}
          {numberField('retrievalMinScore')}
        </div>
      </div>
    ),
    llm: (
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_7rem]">
        <Field id={`${id}-llm`} label="Modelo" before={beforeOf('llmModel')}>
          <Select
            value={config.llmModel}
            onValueChange={(llmModel) => {
              const llmProvider = llms.find(({ model }) => model === llmModel)?.provider
              if (llmProvider) setConfig({ ...config, llmModel, llmProvider })
              reportDirty()
            }}
          >
            <SelectTrigger id={`${id}-llm`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {llms.map(({ provider, model }) => (
                <SelectItem key={model} value={model}>
                  {model} · {serviceLabel(provider)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {numberField('temperature')}
      </div>
    ),
    tts: modelField('ttsModel', 'Voz', TTS_OPTIONS, (option) => {
      const voice = voiceOf(option)
      return voice ? `${voice.voice} · ${voice.language}` : option
    }),
  }

  return (
    <form noValidate onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-4 p-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>Nome da pipeline</Label>
          <Input
            ref={nameRef}
            id={`${id}-name`}
            value={name}
            maxLength={NAME_MAX_LENGTH}
            autoComplete="off"
            placeholder="O que ela tem de diferente"
            aria-invalid={submitted && Boolean(nameProblem)}
            aria-describedby={submitted && nameProblem ? `${id}-name-error` : undefined}
            onChange={(event) => {
              setName(event.target.value)
              reportDirty()
            }}
          />
          {submitted && nameProblem && (
            <p id={`${id}-name-error`} role="alert" className="text-destructive text-xs">
              {nameProblem}
            </p>
          )}
        </div>
        <PipelinePath config={next} fields={fields} />
      </div>

      <footer className="sticky bottom-0 z-10 mt-auto flex flex-wrap items-center justify-end gap-2 rounded-b-xl border-t bg-card px-4 py-3">
        <p
          role="status"
          className="mr-auto basis-full text-muted-foreground text-xs tabular-nums sm:basis-auto"
        >
          {isNew
            ? 'A primeira versão será a v1.'
            : changes === 0
              ? 'Nenhuma alteração.'
              : `${changes} ${changes === 1 ? 'alteração' : 'alterações'}. A v${version} continua como está.`}
        </p>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={!isNew && changes === 0}>
          {isNew ? 'Criar pipeline' : `Salvar como v${version + 1}`}
        </Button>
      </footer>
    </form>
  )
}
