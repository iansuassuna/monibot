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
import { isRepeatedTap, type Tap } from '@/lib/repeated-tap'
import { cn } from '@/lib/utils'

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

/** Moves the focus at once and travels to it, unless the student asked for less motion. */
function focusAndReveal(target: HTMLElement, block: ScrollLogicalPosition) {
  // Focusing scrolls too, in a jump that would cancel the smooth one.
  target.focus({ preventScroll: true })
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  target.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block })
}

function focusOnMount(element: HTMLElement | null) {
  element?.focus({ preventScroll: true })
}

function focusEvaluationTarget(entry: LikertErrorEntry) {
  const target =
    document.getElementById(entry.focusTargetId) ?? document.getElementById(entry.anchorId)
  if (target) focusAndReveal(target, 'center')
}

export function EvaluationForm({ sessionId }: { sessionId: string }) {
  const questionnaire = useQuestionnaire(sessionId)
  const createEvaluation = useCreateEvaluation()
  const [stepIndex, setStepIndex] = useState(0)
  const [navigated, setNavigated] = useState(false)
  const [validationAttempt, setValidationAttempt] = useState(0)
  const errorSummaryRef = useRef<HTMLDivElement>(null)
  const stepTapRef = useRef<Tap | null>(null)
  const sendingRef = useRef(false)
  const stepHeadingRef = useRef<HTMLHeadingElement>(null)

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
    if (errorSummaryRef.current) focusAndReveal(errorSummaryRef.current, 'center')
  }, [validationAttempt])

  if (questionnaire.isPending) {
    return (
      <output aria-busy="true" aria-label="Carregando questionário" className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <div className="flex h-5 items-center">
            <Skeleton className="h-4 w-44" />
          </div>
          <Skeleton className="h-1.5 w-full rounded-full" />
          <div className="flex h-9.5 items-center sm:h-4.5">
            <Skeleton className="h-3 w-full" />
          </div>
        </div>
        <Card className="gap-5 rounded-xl p-5 sm:p-6">
          <div className="flex flex-col gap-1">
            <Skeleton className="h-7 w-56" />
            <Skeleton className="h-5 w-4/5" />
          </div>
          {['1', '2', '3'].map((row) => (
            <Skeleton key={row} className="h-76 w-full rounded-lg sm:h-22" />
          ))}
        </Card>
      </output>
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
          <CardTitle
            ref={focusOnMount}
            tabIndex={-1}
            className="font-semibold text-xl tracking-[-0.02em] outline-none"
          >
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

  // Changing the step, or showing its errors, puts other controls under the finger. The second half
  // of a double tap on "Continuar" would then record an answer that the student did not choose.
  function dropRepeatedTap(event: MouseEvent) {
    if (!stepTapRef.current || !isRepeatedTap(stepTapRef.current, event.nativeEvent)) return
    stepTapRef.current = event.nativeEvent
    event.preventDefault()
    event.stopPropagation()
  }

  // Counted from when the page changed: on a slow phone that can be long after the tap.
  function restartTapWindow() {
    if (stepTapRef.current) {
      const { clientX, clientY, detail } = stepTapRef.current
      stepTapRef.current = { clientX, clientY, detail, timeStamp: performance.now() }
    }
  }

  /** The new step opens like a page: at its top, with its heading focused. */
  function goToStep(index: number) {
    // Rendered here, so that the heading being focused is the new step's.
    flushSync(() => {
      setStepIndex(index)
      setNavigated(true)
    })
    // Instant for everyone: a smooth scroll would run past questions nobody has read yet.
    window.scrollTo({ top: 0, behavior: 'instant' })
    stepHeadingRef.current?.focus({ preventScroll: true })
    restartTapWindow()
  }

  async function next(event: MouseEvent) {
    if (!step) return
    stepTapRef.current = event.nativeEvent
    const valid = await form.trigger(step.fields)
    if (valid) {
      goToStep(stepIndex + 1)
      return
    }
    flushSync(() => setValidationAttempt((count) => count + 1))
    restartTapWindow()
  }

  return (
    <div className="flex flex-col gap-5" onClickCapture={dropRepeatedTap}>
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
          aria-valuenow={progressPercent}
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

      <Card className="gap-5 rounded-xl p-5 ring-1 ring-foreground/10 sm:p-6">
        <div key={step.id} className={cn('flex flex-col gap-1', navigated && 'step-arrival')}>
          <h2
            ref={stepHeadingRef}
            tabIndex={-1}
            className="font-semibold text-foreground text-lg tracking-[-0.015em] outline-none"
          >
            {step.title}
          </h2>
          <p className="text-[13px] text-muted-foreground leading-5">{step.description}</p>
        </div>

        <form
          className="flex flex-col gap-5"
          onSubmit={form.handleSubmit(
            (values) => {
              // A second click can arrive before the button is rendered as disabled.
              if (sendingRef.current) return
              sendingRef.current = true
              createEvaluation.mutate(values, {
                onSettled: () => {
                  sendingRef.current = false
                },
              })
            },
            () => setValidationAttempt((count) => count + 1)
          )}
        >
          <div key={step.id} className={cn(navigated && 'step-arrival')}>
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
          </div>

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
              onClick={(event) => {
                stepTapRef.current = event.nativeEvent
                goToStep(stepIndex - 1)
              }}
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
                className="h-10 min-w-42.5 rounded-lg px-5"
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
