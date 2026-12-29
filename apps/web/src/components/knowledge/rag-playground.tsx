'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import {
  type PlaygroundResponse,
  playgroundRequestSchema,
  RETRIEVAL_DEFAULT_MIN_SCORE,
  RETRIEVAL_DEFAULT_TOP_K,
  RETRIEVAL_MAX_TOP_K,
} from '@monibot/types'
import { type KeyboardEvent, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { usePlayground } from '@/hooks/queries/knowledge'
import { describeError } from '@/lib/errors'
import { ApiError } from '@/lib/rpc'
import { PlaygroundResult } from './playground-result'

type FormInput = z.input<typeof playgroundRequestSchema>
type FormOutput = z.output<typeof playgroundRequestSchema>

/** `keyCode` 229 covers Safari, which ends the composition before this event. */
const isComposing = (event: KeyboardEvent) => event.nativeEvent.isComposing || event.keyCode === 229

export function RagPlayground() {
  const playground = usePlayground()
  // A new comparison clears the mutation's data; the last one holds its place until the next arrives.
  const [comparison, setComparison] = useState<{ id: number; result: PlaygroundResponse }>()
  const [diffShown, setDiffShown] = useState(false)
  // `isPending` changes only on the next render, too late for a quick second Enter.
  const comparing = useRef(false)
  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(playgroundRequestSchema),
    defaultValues: {
      question: '',
      topK: RETRIEVAL_DEFAULT_TOP_K,
      minScore: RETRIEVAL_DEFAULT_MIN_SCORE,
    },
  })
  const { errors } = form.formState

  function compare(values: FormOutput) {
    if (comparing.current) return
    comparing.current = true
    playground.mutate(values, {
      onSuccess: (result) => setComparison((last) => ({ id: (last?.id ?? 0) + 1, result })),
      onSettled: () => {
        comparing.current = false
      },
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-semibold">
          <h2>Playground RAG comparativo</h2>
        </CardTitle>
        <CardDescription className="text-[13px]">
          A mesma dúvida respondida pelo LLM isolado (Sem RAG) e pelo LLM + RAG, com os mesmos
          prompts pedagógicos da sala. Quem responde é o modelo da pipeline padrão.
        </CardDescription>
      </CardHeader>
      <CardContent className="@container flex flex-col gap-4">
        <form
          noValidate
          className="grid grid-cols-2 items-start gap-3 @2xl:grid-cols-[1fr_6rem_7rem_auto]"
          onSubmit={form.handleSubmit(compare)}
        >
          <div className="col-span-2 flex min-w-0 flex-col gap-1.5 @2xl:col-span-1">
            <Label htmlFor="pg-question">Dúvida do estudante</Label>
            <Textarea
              id="pg-question"
              rows={1}
              placeholder="Por que meu laço while nunca termina?"
              className="field-sizing-content max-h-60 min-h-9 resize-none py-1.5"
              aria-invalid={Boolean(errors.question)}
              aria-describedby={errors.question && 'pg-question-error'}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.shiftKey || isComposing(event)) return
                event.preventDefault()
                event.currentTarget.form?.requestSubmit()
              }}
              {...form.register('question')}
            />
            {errors.question && (
              <p id="pg-question-error" role="alert" className="text-destructive text-xs">
                {errors.question.type === 'too_big'
                  ? 'Use no máximo 2000 caracteres.'
                  : 'Escreva a dúvida.'}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pg-topk">Top-K</Label>
            <Input
              id="pg-topk"
              type="number"
              min={1}
              max={RETRIEVAL_MAX_TOP_K}
              className="font-mono tabular-nums"
              aria-invalid={Boolean(errors.topK)}
              aria-describedby={errors.topK && 'pg-topk-error'}
              {...form.register('topK', { valueAsNumber: true })}
            />
            {errors.topK && (
              <p id="pg-topk-error" role="alert" className="text-destructive text-xs">
                Use um inteiro de 1 a {RETRIEVAL_MAX_TOP_K}.
              </p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pg-minscore">Score mín.</Label>
            <Input
              id="pg-minscore"
              type="number"
              step={0.05}
              min={0}
              max={1}
              className="font-mono tabular-nums"
              aria-invalid={Boolean(errors.minScore)}
              aria-describedby={errors.minScore && 'pg-minscore-error'}
              {...form.register('minScore', { valueAsNumber: true })}
            />
            {errors.minScore && (
              <p id="pg-minscore-error" role="alert" className="text-destructive text-xs">
                Use um número de 0 a 1.
              </p>
            )}
          </div>
          <Button
            type="submit"
            disabled={playground.isPending}
            className="col-span-2 min-w-28 @2xl:col-span-1 @2xl:mt-5"
          >
            {playground.isPending && <Spinner aria-hidden="true" />}
            {playground.isPending ? 'Gerando…' : 'Comparar'}
          </Button>
        </form>

        {playground.error && (
          <Alert variant="destructive">
            {playground.error instanceof ApiError &&
            playground.error.code === 'PIPELINE_UNAVAILABLE'
              ? 'A pipeline padrão não pode ser usada agora. Confira ou escolha outra em Pipelines.'
              : describeError(playground.error)}
          </Alert>
        )}
        {comparison && !playground.error && (
          <div
            aria-busy={playground.isPending}
            className="transition-opacity duration-(--motion-hover) aria-busy:opacity-50"
          >
            <PlaygroundResult
              key={comparison.id}
              result={comparison.result}
              diffShown={diffShown}
              onToggleDiff={() => setDiffShown((shown) => !shown)}
            />
          </div>
        )}
      </CardContent>
    </Card>
  )
}
