'use client'

import {
  type PipelineConfigV2,
  type PipelineEditorCatalog,
  pipelineDifferences,
  RETRIEVAL_MAX_TOP_K,
} from '@monibot/types'
import { ChevronsUpDown } from 'lucide-react'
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
import { useModelProviders } from '@/hooks/queries/connections'
import { providerHint, providerLabel } from '@/lib/model-options'
import {
  type ChosenStage,
  checkConfig,
  connectionOptions,
  effortsOf,
  hasOwnVoice,
  hasProviders,
  ISSUE_MESSAGES,
  refusesTemperature,
  servicesOf,
  withConnection,
  withModel,
} from '@/lib/pipeline-editor'
import { EFFORT_LABELS, languageLabel, summarize } from '@/lib/pipelines'
import { cn } from '@/lib/utils'
import { ModelDialog } from './model-dialog'
import { numberFormatter, PipelinePath, type StageKey } from './pipeline-path'
import { VoiceDialog } from './voice-dialog'

const NAME_MAX_LENGTH = 80
/** Whisper has dozens; these are the ones a course here may use. The current one always shows. */
const LANGUAGES = ['pt', 'en', 'es']
const NOT_SENT = 'not-sent'
const ANY_PROVIDER = 'any'

const NUMBER_FIELDS = {
  topK: { label: 'Trechos', min: 1, max: RETRIEVAL_MAX_TOP_K, step: 1, optional: false },
  minScore: { label: 'Similaridade mínima', min: 0, max: 1, step: 0.05, optional: false },
  temperature: { label: 'Temperatura', min: 0, max: 2, step: 0.1, optional: true },
} as const
type NumberField = keyof typeof NUMBER_FIELDS

/** Kept as typed, so that clearing a number does not turn it into 0. */
type NumberTexts = Record<NumberField, string>

function numberProblem(field: NumberField, text: string): string | undefined {
  const { min, max, step, optional } = NUMBER_FIELDS[field]
  if (text.trim() === '') return optional ? undefined : `De ${min} a ${max}.`
  const value = Number(text)
  if (Number.isNaN(value) || value < min || value > max) return `De ${min} a ${max}.`
  return step === 1 && !Number.isInteger(value) ? 'Use um número inteiro.' : undefined
}

const describeNumber = (value: number | null) =>
  value === null ? 'não enviada' : numberFormatter.format(value)

interface Hint {
  text: string
  tone: 'muted' | 'warning' | 'error'
}

const HINT_TONES: Record<Hint['tone'], string> = {
  muted: 'text-muted-foreground',
  warning: 'text-warning-ink',
  error: 'text-destructive',
}

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string
  label: string
  hint: Hint | undefined
  children: ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Label htmlFor={id} className="text-muted-foreground text-xs">
        {label}
      </Label>
      {children}
      {/* Always one line high: a changed field must not push the next ones. */}
      <p id={`${id}-hint`} className={cn('min-h-4 text-xs', hint && HINT_TONES[hint.tone])}>
        {hint?.text}
      </p>
    </div>
  )
}

/** Who runs the model on OpenRouter, asked each time: it changes without notice. */
function ProviderField({
  id,
  llm,
  issue,
  disabled,
  onChange,
}: {
  id: string
  llm: PipelineConfigV2['llm']
  /** What is known of the choice before OpenRouter answers. */
  issue: Hint | undefined
  disabled: boolean
  onChange: (provider: string | undefined) => void
}) {
  const { model, provider: chosen } = llm
  const { data, isPending, isError } = useModelProviders({
    revisionId: llm.connectionRevisionId,
    model,
  })
  const isUnlisted = chosen && !data?.some(({ id }) => id === chosen)
  const told = data && providerHint(chosen, data, llm.temperature)
  const hint: Hint | undefined =
    told?.tone === 'warning'
      ? told
      : (issue ??
        told ??
        (isError ? { text: 'Não foi possível consultar a OpenRouter.', tone: 'muted' } : undefined))
  return (
    <Field id={id} label="Quem roda o modelo" hint={hint}>
      <Select
        value={chosen ?? ANY_PROVIDER}
        onValueChange={(value) => onChange(value === ANY_PROVIDER ? undefined : value)}
        disabled={disabled}
      >
        <SelectTrigger
          id={id}
          className="w-full"
          aria-describedby={`${id}-hint`}
          aria-invalid={hint?.tone === 'error'}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          <SelectItem value={ANY_PROVIDER}>Qualquer empresa, a cada resposta</SelectItem>
          {isUnlisted && <SelectItem value={chosen}>{chosen}</SelectItem>}
          {data?.map((provider) => (
            <SelectItem key={provider.id} value={provider.id}>
              {providerLabel(provider)}
            </SelectItem>
          ))}
          {isPending && (
            <SelectItem value="loading" disabled>
              Consultando a OpenRouter…
            </SelectItem>
          )}
        </SelectContent>
      </Select>
    </Field>
  )
}

interface PipelineEditorProps {
  /** What the fields start with and the changes are counted from. */
  initial: { name: string; config: PipelineConfigV2 }
  isNew: boolean
  catalog: PipelineEditorCatalog
  isSaving: boolean
  /** Why the last attempt to save failed. */
  problem: string | undefined
  onSave: (name: string, config: PipelineConfigV2, publish: boolean) => void
  onCancel: () => void
  onDirtyChange: (dirty: boolean) => void
}

/** The pipeline's own path with fields in place of the values. */
export function PipelineEditor({
  initial,
  isNew,
  catalog,
  isSaving,
  problem,
  onSave,
  onCancel,
  onDirtyChange,
}: PipelineEditorProps) {
  const id = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(initial.name)
  const [config, setConfig] = useState(initial.config)
  const [numbers, setNumbers] = useState<NumberTexts>({
    topK: String(initial.config.retrieval.topK),
    minScore: String(initial.config.retrieval.minScore),
    temperature: String(initial.config.llm.temperature ?? ''),
  })
  const [submitted, setSubmitted] = useState(false)
  const [choosing, setChoosing] = useState<ChosenStage | 'voice'>()

  useEffect(() => nameRef.current?.focus(), [])

  // What was typed stays in `numbers`, and comes back with a model that takes it.
  const noTemperature = refusesTemperature(config.llm, catalog)
  const next: PipelineConfigV2 = {
    ...config,
    retrieval: {
      ...config.retrieval,
      topK: Number(numbers.topK),
      minScore: Number(numbers.minScore),
    },
    llm: {
      ...config.llm,
      temperature:
        noTemperature || numbers.temperature.trim() === '' ? null : Number(numbers.temperature),
    },
  }
  const changed = pipelineDifferences(initial.config, next).filter(
    // They follow the connection and the voice's model.
    (path, _index, paths) =>
      !path.endsWith('.adapterId') &&
      !(path === 'tts.voice' && hasOwnVoice(next.tts.model)) &&
      !(path === 'stt.mode' && paths.includes('stt.model')) &&
      !(path === 'tts.sampleRateHz' && paths.includes('tts.model'))
  )
  const changes = changed.length + (name.trim() === initial.name ? 0 : 1)
  const nameProblem = name.trim() === '' ? 'Informe um nome.' : undefined
  const isIncomplete =
    [next.stt.model, next.llm.model, next.tts.model, next.tts.voice].some((text) => !text.trim()) ||
    (Object.keys(NUMBER_FIELDS) as NumberField[]).some(
      (field) => !(field === 'temperature' && noTemperature) && numberProblem(field, numbers[field])
    )
  const issues = checkConfig(next, catalog)
  const services = servicesOf(catalog)
  const blocksPublishing = issues.some(({ severity }) => severity === 'error')

  const edit = (config: PipelineConfigV2) => {
    setConfig(config)
    onDirtyChange(true)
  }

  const save = (publish: boolean) => {
    setSubmitted(true)
    if (nameProblem) return nameRef.current?.focus()
    if (isIncomplete) {
      return formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    }
    onSave(name.trim(), next, publish)
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    save(false)
  }

  /** The problem of a field, or what it had before. */
  const hintOf = (paths: string[], before: string | undefined, own?: string): Hint | undefined => {
    if (own) return { text: own, tone: 'error' }
    const issue =
      issues.find(({ path, severity }) => paths.includes(path) && severity === 'error') ??
      issues.find(({ path }) => paths.includes(path))
    if (issue) {
      const tone = issue.severity === 'error' ? 'error' : 'warning'
      return { text: ISSUE_MESSAGES[issue.code], tone }
    }
    const isChanged = !isNew && paths.some((path) => changed.includes(path))
    return isChanged && before ? { text: `Antes: ${before}`, tone: 'muted' } : undefined
  }

  const choice = (
    key: string,
    label: string,
    value: string,
    options: readonly { value: string; label: string }[],
    hint: Hint | undefined,
    onChange: (value: string) => void
  ) => (
    <Field id={`${id}-${key}`} label={label} hint={hint}>
      <Select value={value} onValueChange={onChange} disabled={isSaving}>
        <SelectTrigger
          id={`${id}-${key}`}
          className="w-full"
          aria-describedby={`${id}-${key}-hint`}
          aria-invalid={hint?.tone === 'error'}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )

  const connectionField = (stage: ChosenStage) => {
    const chosen = config[stage].connectionRevisionId
    const before = initial.config[stage].connectionRevisionId
    const options = connectionOptions(catalog, stage, chosen)
    const labelOfBefore = connectionOptions(catalog, stage, before).find(
      ({ revisionId }) => revisionId === before
    )?.label
    return choice(
      `${stage}-connection`,
      'Conexão',
      chosen,
      options.map(({ revisionId, label }) => ({ value: revisionId, label })),
      hintOf([`${stage}.connectionRevisionId`, `${stage}.adapterId`], labelOfBefore),
      (revisionId) => edit(withConnection(config, stage, revisionId, catalog))
    )
  }

  /** What is chosen by comparing opens a list with details instead of a menu. */
  const comparedField = (
    key: ChosenStage | 'voice',
    label: string,
    value: { id: string; name: string },
    hint: Hint | undefined,
    renderDialog: (dialog: { open: boolean; onOpenChange: (open: boolean) => void }) => ReactNode
  ) => {
    const fieldId = `${id}-${key === 'voice' ? key : `${key}-model`}`
    return (
      <Field id={fieldId} label={label} hint={hint}>
        <Button
          id={fieldId}
          type="button"
          variant="outline"
          disabled={isSaving}
          aria-haspopup="dialog"
          aria-describedby={`${fieldId}-hint`}
          aria-invalid={hint?.tone === 'error'}
          title={value.id}
          onClick={() => setChoosing(key)}
          className="w-full justify-between gap-2 px-2.5 font-normal"
        >
          <span className={cn('truncate', !value.id && 'text-muted-foreground')}>
            {value.name || 'Escolher…'}
          </span>
          <ChevronsUpDown aria-hidden="true" className="text-muted-foreground" />
        </Button>
        {renderDialog({
          open: choosing === key,
          onOpenChange: (open) => setChoosing(open ? key : undefined),
        })}
      </Field>
    )
  }
  const connectionOf = (stage: ChosenStage) =>
    catalog.connections.find(({ revisionId }) => revisionId === config[stage].connectionRevisionId)

  const modelField = (stage: ChosenStage) => {
    const { model } = config[stage]
    const own = model.trim() === '' ? 'Escolha o modelo.' : undefined
    const paths = [`${stage}.model`, `${stage}.mode`, `${stage}.sampleRateHz`]
    return comparedField(
      stage,
      'Modelo',
      { id: model, name: model },
      hintOf(paths, initial.config[stage].model, own),
      (dialog) => (
        <ModelDialog
          stage={stage}
          connection={connectionOf(stage)}
          inUse={model}
          onUse={(chosen) => {
            setChoosing(undefined)
            const changed = withModel(config, stage, chosen, catalog)
            if (pipelineDifferences(config, changed).length > 0) edit(changed)
          }}
          {...dialog}
        />
      )
    )
  }

  const voiceField = () => {
    const { voice, model } = config.tts
    const nameOf = ({ connectionRevisionId, voice }: PipelineConfigV2['tts']) =>
      services[connectionRevisionId]?.voiceNames?.[voice] ?? voice
    return comparedField(
      'voice',
      'Voz',
      { id: voice, name: nameOf(config.tts) },
      hintOf(
        ['tts.voice'],
        nameOf(initial.config.tts),
        voice.trim() === '' ? 'Escolha a voz.' : undefined
      ),
      (dialog) => (
        <VoiceDialog
          connection={connectionOf('tts')}
          model={model}
          inUse={voice}
          onUse={(chosen) => {
            setChoosing(undefined)
            if (chosen !== voice) edit({ ...config, tts: { ...config.tts, voice: chosen } })
          }}
          {...dialog}
        />
      )
    )
  }

  const numberField = (
    field: NumberField,
    path: string,
    before: number | null,
    refusal?: string
  ) => {
    const { label, min, max, step, optional } = NUMBER_FIELDS[field]
    const text = refusal ? '' : numbers[field]
    const own = numberProblem(field, text)
    const empty = refusal ?? 'Vazia: o serviço decide.'
    const hint =
      (refusal ? undefined : hintOf([path], describeNumber(before), own)) ??
      (optional && text.trim() === '' ? { text: empty, tone: 'muted' as const } : undefined)
    return (
      <Field id={`${id}-${field}`} label={label} hint={hint}>
        <Input
          id={`${id}-${field}`}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={text}
          disabled={isSaving || refusal !== undefined}
          aria-invalid={Boolean(own)}
          aria-describedby={`${id}-${field}-hint`}
          className="h-8 font-mono tabular-nums"
          onChange={(event) => {
            setNumbers({ ...numbers, [field]: event.target.value })
            onDirtyChange(true)
          }}
        />
      </Field>
    )
  }

  const { stt, retrieval, llm, tts } = config
  const effortLabel = (effort: string | null) =>
    effort === null ? 'Não enviar' : (EFFORT_LABELS[effort] ?? effort)
  const efforts = effortsOf(llm, catalog)
  const effortHint = hintOf(
    ['llm.reasoningEffort'],
    effortLabel(initial.config.llm.reasoningEffort)
  )
  const embeddingIssue = issues.find(
    ({ path, severity }) => path.startsWith('retrieval.embeddings') && severity === 'error'
  )

  const fields: Partial<Record<StageKey, ReactNode>> = {
    stt: (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-3 gap-y-1 sm:grid-cols-2">
        {connectionField('stt')}
        {choice(
          'language',
          'Idioma',
          stt.language,
          [...new Set([initial.config.stt.language, ...LANGUAGES])].map((language) => ({
            value: language,
            label: languageLabel(language),
          })),
          hintOf(['stt.language'], languageLabel(initial.config.stt.language)),
          (language) => edit({ ...config, stt: { ...stt, language } })
        )}
        <div className="sm:col-span-2">{modelField('stt')}</div>
      </div>
    ),
    retrieval: (
      <div className="flex flex-col gap-2">
        <div className="text-[13px] leading-5">
          <p className="wrap-anywhere font-medium">{retrieval.embeddings.model}</p>
          <p className={cn('text-xs', HINT_TONES[embeddingIssue ? 'error' : 'muted'])}>
            {embeddingIssue
              ? ISSUE_MESSAGES[embeddingIssue.code]
              : 'O modelo com que o material foi indexado. Outro exigiria indexar tudo de novo.'}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {numberField('topK', 'retrieval.topK', initial.config.retrieval.topK)}
          {numberField('minScore', 'retrieval.minScore', initial.config.retrieval.minScore)}
        </div>
      </div>
    ),
    llm: (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-3 gap-y-1 sm:grid-cols-2">
        {connectionField('llm')}
        {numberField(
          'temperature',
          'llm.temperature',
          initial.config.llm.temperature,
          noTemperature ? 'Este modelo não aceita temperatura.' : undefined
        )}
        <div className="sm:col-span-2">{modelField('llm')}</div>
        {llm.model && (llm.provider || hasProviders(llm, catalog)) && (
          <div className="sm:col-span-2">
            <ProviderField
              id={`${id}-provider`}
              llm={next.llm}
              issue={hintOf(['llm.provider'], initial.config.llm.provider ?? 'qualquer empresa')}
              disabled={isSaving}
              onChange={(provider) => edit({ ...config, llm: { ...llm, provider } })}
            />
          </div>
        )}
        {(efforts.length > 0 || llm.reasoningEffort || effortHint) &&
          choice(
            'effort',
            'Esforço de raciocínio',
            llm.reasoningEffort ?? NOT_SENT,
            [...new Set([null, llm.reasoningEffort, ...efforts])].map((effort) => ({
              value: effort ?? NOT_SENT,
              label: effortLabel(effort),
            })),
            effortHint,
            (value) =>
              edit({
                ...config,
                llm: {
                  ...llm,
                  reasoningEffort: efforts.find((effort) => effort === value) ?? null,
                },
              })
          )}
      </div>
    ),
    tts: (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-3 gap-y-1 sm:grid-cols-2">
        {connectionField('tts')}
        <div className="sm:col-span-2">{modelField('tts')}</div>
        {tts.model && !hasOwnVoice(tts.model) && (
          <div className="sm:col-span-2">{voiceField()}</div>
        )}
      </div>
    ),
  }

  const summary = summarize({ config: next, services })
  const status = blocksPublishing
    ? 'Com problemas: dá para salvar o rascunho, mas não publicar.'
    : isNew
      ? 'Só entra em Nova sessão depois de publicada.'
      : changes === 0
        ? 'Nenhuma alteração.'
        : `${changes} ${changes === 1 ? 'alteração' : 'alterações'}. Sessões já criadas não mudam.`

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={submit}
      aria-label={isNew ? 'Nova pipeline' : `Editar ${initial.name}`}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex flex-col gap-4 p-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>Nome da pipeline</Label>
          <Input
            ref={nameRef}
            id={`${id}-name`}
            value={name}
            disabled={isSaving}
            maxLength={NAME_MAX_LENGTH}
            autoComplete="off"
            placeholder="O que ela tem de diferente"
            aria-invalid={submitted && Boolean(nameProblem)}
            aria-describedby={submitted && nameProblem ? `${id}-name-error` : undefined}
            onChange={(event) => {
              setName(event.target.value)
              onDirtyChange(true)
            }}
          />
          {submitted && nameProblem && (
            <p id={`${id}-name-error`} role="alert" className="text-destructive text-xs">
              {nameProblem}
            </p>
          )}
        </div>
        <PipelinePath summary={summary} fields={fields} />
      </div>

      <footer className="sticky bottom-0 z-10 mt-auto flex flex-wrap items-center justify-end gap-2 rounded-b-xl border-t bg-card px-4 py-3">
        <p
          role={problem ? 'alert' : 'status'}
          className={cn(
            'mr-auto basis-full text-xs tabular-nums sm:flex-1 sm:basis-40',
            problem ? 'text-destructive' : 'text-muted-foreground'
          )}
        >
          {problem ?? status}
        </p>
        <Button type="button" variant="outline" disabled={isSaving} onClick={onCancel}>
          Cancelar
        </Button>
        <Button
          type="submit"
          variant="outline"
          disabled={isSaving || (!isNew && changes === 0)}
          className="min-w-32"
        >
          {isSaving ? 'Salvando…' : 'Salvar rascunho'}
        </Button>
        <Button
          type="button"
          disabled={isSaving || blocksPublishing || (!isNew && changes === 0)}
          onClick={() => save(true)}
        >
          Salvar e publicar
        </Button>
      </footer>
    </form>
  )
}
