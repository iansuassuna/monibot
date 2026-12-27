'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { type createUserEvaluationSchema, evaluationSchemaFor, LIKERT_MIN } from '@monibot/types'
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2 } from 'lucide-react'
import Link from 'next/link'
import { type MouseEvent, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Controller, type FieldPath, useForm } from 'react-hook-form'
import type { z } from 'zod'
import {
  AccessibleLikertRow,
  buildLikertErrorSummary,
  type LikertErrorEntry,
  likertItemAnchorId,
  likertOptionInputId,
} from '@/components/domain/accessible-likert-row'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { useCreateEvaluation, useQuestionnaire } from '@/hooks/queries/evaluations'
import { describeError } from '@/lib/errors'
import {
  AVATAR_NATURALNESS_ITEM,
  SUS_ITEMS,
  TAM_EASE_OF_USE_ITEMS,
  TAM_USEFULNESS_ITEMS,
} from '@/lib/questionnaires'
import { cn } from '@/lib/utils'
import { motionSafeScrollBehavior, withViewTransition } from '@/lib/view-transition'

const DOUBLE_CLICK_MS = 500
const DOUBLE_CLICK_RADIUS_PX = 40

type FormInput = z.input<typeof createUserEvaluationSchema>
type FormOutput = z.output<typeof createUserEvaluationSchema>

interface Step {
  id: 'sus' | 'usefulness' | 'ease' | 'avatar' | 'comments'
  shortLabel: string
  title: string
  description: string
  fields: FieldPath<FormInput>[]
}

const BASE_STEPS: Step[] = [
  {
    id: 'sus',
    shortLabel: 'Escala SUS',
    title: 'Usabilidade do sistema',
    description: 'Escala SUS — marque o quanto você concorda com cada afirmação.',
    fields: ['susAnswers'],
  },
  {
    id: 'usefulness',
    shortLabel: 'Utilidade (TAM)',
    title: 'Utilidade percebida',
    description: 'O quanto o MoniBot ajuda nos seus estudos de programação.',
    fields: ['tamPerceivedUsefulnessAnswers'],
  },
  {
    id: 'ease',
    shortLabel: 'Facilidade (TAM)',
    title: 'Facilidade de uso',
    description: 'O quanto foi fácil conversar e interagir com o MoniBot.',
    fields: ['tamPerceivedEaseOfUseAnswers'],
  },
  {
    id: 'avatar',
    shortLabel: 'Avatar',
    title: 'Naturalidade do avatar',
    description: 'Sobre a presença visual do MoniBot durante a monitoria.',
    fields: ['avatarNaturalnessScore'],
  },
  {
    id: 'comments',
    shortLabel: 'Comentários',
    title: 'Comentários finais',
    description: 'Opcional: conte o que funcionou bem ou o que podemos melhorar.',
    fields: ['comments'],
  },
]

interface LikertGroupProps {
  form: ReturnType<typeof useForm<FormInput, unknown, FormOutput>>
  field: 'susAnswers' | 'tamPerceivedUsefulnessAnswers' | 'tamPerceivedEaseOfUseAnswers'
  items: readonly string[]
  numbered?: boolean
}

function LikertGroup({ form, field, items, numbered }: LikertGroupProps) {
  const invalid = Boolean(form.formState.errors[field])
  return (
    <div className="flex flex-col gap-6">
      {items.map((statement, index) => (
        <Controller
          key={statement}
          control={form.control}
          name={`${field}.${index}`}
          render={({ field: item }) => (
            <AccessibleLikertRow
              id={likertItemAnchorId(field, index)}
              name={`${field}-${index}`}
              number={numbered ? index + 1 : undefined}
              statement={statement}
              value={item.value}
              onChange={(value) => {
                item.onChange(value)
                // Clear the step's "answer everything" error as soon as the last gap is filled.
                if (invalid) void form.trigger(field)
              }}
              invalid={invalid && item.value === undefined}
            />
          )}
        />
      ))}
    </div>
  )
}

function focusEvaluationTarget(entry: LikertErrorEntry) {
  const target =
    document.getElementById(entry.focusTargetId) ?? document.getElementById(entry.anchorId)
  if (!target) return
  target.scrollIntoView({ behavior: motionSafeScrollBehavior(), block: 'center' })
  target.focus()
}

export function EvaluationForm({ sessionId }: { sessionId: string }) {
  const questionnaire = useQuestionnaire(sessionId)
  const createEvaluation = useCreateEvaluation()
  const [stepIndex, setStepIndex] = useState(0)
  const [validationAttempt, setValidationAttempt] = useState(0)
  const [stepArriving, setStepArriving] = useState(false)
  const errorSummaryRef = useRef<HTMLDivElement>(null)
  const stepHeadingRef = useRef<HTMLHeadingElement>(null)
  const changingStep = useRef(false)
  const lastStepClick = useRef<{ x: number; y: number; at: number } | null>(null)

  const form = useForm<FormInput, unknown, FormOutput>({
    // The form only renders once the questionnaire is loaded.
    resolver: zodResolver(
      evaluationSchemaFor({ avatarEnabled: questionnaire.data?.avatarRated ?? false })
    ),
    defaultValues: {
      sessionId,
      susAnswers: [],
      tamPerceivedUsefulnessAnswers: [],
      tamPerceivedEaseOfUseAnswers: [],
      avatarNaturalnessScore: null,
      comments: '',
    },
  })

  const steps = questionnaire.data?.avatarRated
    ? BASE_STEPS
    : BASE_STEPS.filter((step) => step.id !== 'avatar')
  const step = steps[stepIndex] ?? steps[0]

  const getStepErrorEntries = (): LikertErrorEntry[] => {
    if (!step) return []
    if (step.id === 'sus' && form.formState.errors.susAnswers) {
      return buildLikertErrorSummary('susAnswers', SUS_ITEMS, form.getValues('susAnswers'), true)
    }
    if (step.id === 'usefulness' && form.formState.errors.tamPerceivedUsefulnessAnswers) {
      return buildLikertErrorSummary(
        'tamPerceivedUsefulnessAnswers',
        TAM_USEFULNESS_ITEMS,
        form.getValues('tamPerceivedUsefulnessAnswers')
      )
    }
    if (step.id === 'ease' && form.formState.errors.tamPerceivedEaseOfUseAnswers) {
      return buildLikertErrorSummary(
        'tamPerceivedEaseOfUseAnswers',
        TAM_EASE_OF_USE_ITEMS,
        form.getValues('tamPerceivedEaseOfUseAnswers')
      )
    }
    if (step.id === 'avatar' && form.formState.errors.avatarNaturalnessScore) {
      const anchorId = likertItemAnchorId('avatarNaturalnessScore')
      return [
        {
          anchorId,
          focusTargetId: likertOptionInputId(anchorId, LIKERT_MIN),
          label: AVATAR_NATURALNESS_ITEM,
        },
      ]
    }
    return []
  }

  const errorEntries = getStepErrorEntries()

  // Only a failed attempt may move the focus. If answering a question did, the arrow keys would stop
  // reaching its options and the first one would be recorded instead of the student's choice.
  useEffect(() => {
    if (validationAttempt === 0) return
    errorSummaryRef.current?.focus()
    errorSummaryRef.current?.scrollIntoView({
      behavior: motionSafeScrollBehavior(),
      block: 'nearest',
    })
  }, [validationAttempt])

  if (questionnaire.isPending) {
    return (
      <Card aria-busy="true" aria-label="Carregando questionário" className="gap-5 p-6">
        <Skeleton className="h-4 w-44" />
        <Skeleton className="h-1.5 w-full rounded-full" />
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </Card>
    )
  }

  if (questionnaire.error) {
    return (
      <Alert variant="destructive" className="rounded-xl">
        <AlertCircle aria-hidden="true" className="size-4" />
        <AlertTitle className="font-semibold text-sm">
          Não foi possível carregar a avaliação
        </AlertTitle>
        <AlertDescription>{describeError(questionnaire.error)}</AlertDescription>
      </Alert>
    )
  }

  if (createEvaluation.isSuccess) {
    return (
      <Card className="items-center p-6 text-center sm:p-8">
        <CardHeader className="w-full justify-items-center gap-2">
          <CheckCircle2 className="size-10 text-success" aria-hidden="true" />
          <CardTitle className="font-semibold text-xl tracking-[-0.02em]">
            Obrigado pela avaliação!
          </CardTitle>
          <CardDescription className="max-w-md text-pretty">
            Suas respostas foram registradas e ajudam a pesquisa sobre monitoria inteligente.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline" size="lg" className="h-10 rounded-lg px-5">
            <Link href="/">Voltar ao início</Link>
          </Button>
        </CardContent>
      </Card>
    )
  }

  if (!step) return null
  const isLast = stepIndex === steps.length - 1
  const progressPercent = Math.round(((stepIndex + 1) / steps.length) * 100)

  function rememberStepClick(event: MouseEvent) {
    // Clicks made with the keyboard have no position, and no second half to land elsewhere.
    lastStepClick.current =
      event.detail === 0 ? null : { x: event.clientX, y: event.clientY, at: event.timeStamp }
  }

  // Both a new step and the error summary move the page under the pointer. Without this, the second
  // half of a double click on "Continuar" would record an answer nobody chose, or send the form.
  function dropSecondHalfOfDoubleClick(event: MouseEvent) {
    const first = lastStepClick.current
    if (!first || event.detail === 0 || event.timeStamp - first.at > DOUBLE_CLICK_MS) return
    if (Math.hypot(event.clientX - first.x, event.clientY - first.y) > DOUBLE_CLICK_RADIUS_PX)
      return
    event.preventDefault()
    event.stopPropagation()
  }

  function changeStep(target: number) {
    changingStep.current = true
    void withViewTransition(() => {
      flushSync(() => {
        setStepIndex(target)
        setStepArriving(true)
      })
      stepHeadingRef.current?.focus({ preventScroll: true })
      window.scrollTo({ top: 0, behavior: motionSafeScrollBehavior() })
      changingStep.current = false
    }).then(() => setStepArriving(false))
  }

  async function next(event: MouseEvent) {
    if (!step || changingStep.current) return
    rememberStepClick(event)
    changingStep.current = true
    const valid = await form.trigger(step.fields)
    if (valid) {
      changeStep(stepIndex + 1)
      return
    }
    changingStep.current = false
    setValidationAttempt((count) => count + 1)
  }

  function back(event: MouseEvent) {
    if (changingStep.current) return
    rememberStepClick(event)
    changeStep(stepIndex - 1)
  }

  return (
    <div className="flex flex-col gap-5" onClickCapture={dropSecondHalfOfDoubleClick}>
      <section aria-label="Progresso da avaliação" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2 text-[13px]">
          <span className="font-semibold text-foreground">
            Etapa {stepIndex + 1} de {steps.length} — {step.shortLabel}
          </span>
          <span className="font-medium font-mono text-muted-foreground text-xs tabular-nums">
            {progressPercent}% concluído
          </span>
        </div>

        <Progress
          value={progressPercent}
          aria-label="Progresso da avaliação"
          className="h-1.5 bg-muted"
        />

        <ol className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-0.5 text-xs">
          {steps.map((item, index) => (
            <li
              key={item.id}
              aria-current={index === stepIndex ? 'step' : undefined}
              className={cn(
                'tabular-nums',
                index === stepIndex
                  ? 'font-semibold text-primary'
                  : index < stepIndex
                    ? 'text-foreground'
                    : 'text-muted-foreground'
              )}
            >
              {index + 1}. {item.shortLabel}
            </li>
          ))}
        </ol>
      </section>

      {errorEntries.length > 0 && (
        <div
          ref={errorSummaryRef}
          tabIndex={-1}
          role="alert"
          aria-labelledby="evaluation-error-summary-title"
          className="rounded-xl border-2 border-destructive bg-card p-4 outline-none focus-visible:outline-[3px] focus-visible:outline-focus-high-contrast-ink focus-visible:shadow-[0_0_0_6px_var(--focus-high-contrast)]"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
            <div className="flex flex-col gap-2">
              <h2
                id="evaluation-error-summary-title"
                className="font-semibold text-destructive text-sm"
              >
                Responda{' '}
                {errorEntries.length === 1 ? 'a afirmação pendente' : 'as afirmações pendentes'}{' '}
                para continuar
              </h2>
              <ul className="flex flex-col gap-1.5 text-sm">
                {errorEntries.map((entry) => (
                  <li key={entry.anchorId}>
                    <a
                      href={`#${entry.anchorId}`}
                      onClick={(event) => {
                        event.preventDefault()
                        focusEvaluationTarget(entry)
                      }}
                      className="font-medium text-destructive underline underline-offset-4 hover:text-destructive/80 focus-visible:rounded-sm focus-visible:outline-[3px] focus-visible:outline-focus-high-contrast-ink focus-visible:shadow-[0_0_0_6px_var(--focus-high-contrast)]"
                    >
                      {entry.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Only the leaving step is named, so it fades out over the new one. The browser gives no
          clicks to a named element during the transition, and an answer given then would be lost. */}
      <Card
        className={cn(
          'gap-5 rounded-xl p-5 ring-1 ring-foreground/10 sm:p-6',
          !stepArriving && 'evaluation-step'
        )}
      >
        <div className="flex flex-col gap-1">
          <h2
            key={step.id}
            ref={stepHeadingRef}
            tabIndex={-1}
            className="rounded-sm font-semibold text-foreground text-lg tracking-[-0.015em] focus-visible:outline-[3px] focus-visible:outline-focus-high-contrast-ink focus-visible:shadow-[0_0_0_6px_var(--focus-high-contrast)]"
          >
            {step.title}
          </h2>
          <p className="text-[13px] text-muted-foreground leading-5">{step.description}</p>
        </div>

        <form
          className="flex flex-col gap-5"
          onSubmit={form.handleSubmit(
            (values) => createEvaluation.mutate(values),
            () => setValidationAttempt((count) => count + 1)
          )}
        >
          {step.id === 'sus' && (
            <LikertGroup form={form} field="susAnswers" items={SUS_ITEMS} numbered />
          )}
          {step.id === 'usefulness' && (
            <LikertGroup
              form={form}
              field="tamPerceivedUsefulnessAnswers"
              items={TAM_USEFULNESS_ITEMS}
              numbered
            />
          )}
          {step.id === 'ease' && (
            <LikertGroup
              form={form}
              field="tamPerceivedEaseOfUseAnswers"
              items={TAM_EASE_OF_USE_ITEMS}
              numbered
            />
          )}
          {step.id === 'avatar' && (
            <Controller
              control={form.control}
              name="avatarNaturalnessScore"
              render={({ field, fieldState }) => (
                <AccessibleLikertRow
                  id={likertItemAnchorId('avatarNaturalnessScore')}
                  name="avatarNaturalnessScore"
                  statement={AVATAR_NATURALNESS_ITEM}
                  value={field.value ?? undefined}
                  onChange={(value) => {
                    field.onChange(value)
                    if (fieldState.invalid) void form.trigger(field.name)
                  }}
                  invalid={fieldState.invalid}
                />
              )}
            />
          )}
          {step.id === 'comments' && (
            <Field>
              <FieldLabel htmlFor="comments">Comentários (opcional)</FieldLabel>
              <FieldDescription>
                O que funcionou bem ou o que podemos melhorar na monitoria?
              </FieldDescription>
              <Textarea
                id="comments"
                rows={4}
                maxLength={5000}
                placeholder="Escreva suas observações aqui…"
                className="rounded-lg"
                {...form.register('comments')}
              />
            </Field>
          )}

          {createEvaluation.error && (
            <Alert variant="destructive" className="rounded-xl">
              <AlertCircle aria-hidden="true" className="size-4" />
              <AlertTitle className="font-semibold text-sm">
                Não foi possível enviar a avaliação
              </AlertTitle>
              <AlertDescription>{describeError(createEvaluation.error)}</AlertDescription>
            </Alert>
          )}

          <div className="flex items-center justify-between gap-3 border-border border-t pt-4">
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={stepIndex === 0}
              onClick={back}
              className="h-10 rounded-lg px-4"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              <span>Voltar</span>
            </Button>

            {/* Distinct keys: reused, the button clicked to continue turns into the submit one during
                that same click, which then sends the form and skips the last step. */}
            {isLast ? (
              <Button
                key="submit"
                type="submit"
                size="lg"
                disabled={createEvaluation.isPending}
                className="h-10 rounded-lg px-5"
              >
                {createEvaluation.isPending ? (
                  <>
                    <Spinner aria-hidden="true" className="size-4" />
                    <span>Enviando…</span>
                  </>
                ) : (
                  <>
                    <span>Enviar avaliação</span>
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </>
                )}
              </Button>
            ) : (
              <Button
                key="next"
                type="button"
                size="lg"
                onClick={next}
                className="h-10 rounded-lg px-5"
              >
                <span>Continuar</span>
                <ArrowRight aria-hidden="true" className="size-4" />
              </Button>
            )}
          </div>
        </form>
      </Card>
    </div>
  )
}
