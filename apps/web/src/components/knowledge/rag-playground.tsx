'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import {
  playgroundRequestSchema,
  RETRIEVAL_DEFAULT_MIN_SCORE,
  RETRIEVAL_DEFAULT_TOP_K,
  RETRIEVAL_MAX_TOP_K,
  type RetrievedChunk,
} from '@monibot/types'
import { FlaskConical, Highlighter } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'
import { RagSourceCard } from '@/components/domain/rag-source-card'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader } from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { usePlayground } from '@/hooks/queries/knowledge'
import { describeError } from '@/lib/errors'

type FormInput = z.input<typeof playgroundRequestSchema>
type FormOutput = z.output<typeof playgroundRequestSchema>

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
}

function normalizeForDiff(sentence: string): string {
  return sentence.toLowerCase().replace(/\s+/g, ' ').trim()
}

function HighlightedRagAnswer({
  ragAnswer,
  baselineAnswer,
  highlightDiff,
}: {
  ragAnswer: string
  baselineAnswer: string
  highlightDiff: boolean
}) {
  if (!highlightDiff) {
    return <p className="whitespace-pre-wrap text-sm leading-relaxed">{ragAnswer}</p>
  }

  const baselineSet = new Set(splitSentences(baselineAnswer).map(normalizeForDiff))
  const sentences = splitSentences(ragAnswer)

  return (
    <p className="whitespace-pre-wrap text-sm leading-relaxed">
      {sentences.map((sentence) => {
        const isUnique = !baselineSet.has(normalizeForDiff(sentence))
        return (
          <span key={sentence} className="mr-1 inline">
            {isUnique ? (
              <mark className="rounded-sm bg-diff-highlight px-1 py-0.5 text-diff-highlight-fg">
                {sentence}
              </mark>
            ) : (
              sentence
            )}
          </span>
        )
      })}
    </p>
  )
}

function ChunkList({ chunks }: { chunks: RetrievedChunk[] }) {
  if (chunks.length === 0) {
    return (
      <Empty className="border py-6">
        <EmptyHeader>
          <EmptyDescription className="text-xs">
            Nenhum trecho acima do limiar de similaridade configurado.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }
  return (
    <div className="flex flex-col gap-2.5">
      {chunks.map((chunk, idx) => (
        <RagSourceCard
          key={chunk.chunkId}
          index={idx + 1}
          documentTitle={chunk.documentTitle}
          section={chunk.metadata.section}
          score={chunk.score}
          excerpt={chunk.content}
          isCode={chunk.metadata.isCode}
          density="detailed"
          scorePrecision={3}
          copyable
        />
      ))}
    </div>
  )
}

export function RagPlayground() {
  const playground = usePlayground()
  const [highlightDiff, setHighlightDiff] = useState(false)
  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(playgroundRequestSchema),
    defaultValues: {
      question: '',
      topK: RETRIEVAL_DEFAULT_TOP_K,
      minScore: RETRIEVAL_DEFAULT_MIN_SCORE,
    },
  })
  const result = playground.data

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <CardTitle className="flex items-center gap-2 text-base">
            <FlaskConical className="size-4 text-primary" aria-hidden="true" />
            Playground RAG comparativo
          </CardTitle>
          <CardDescription>
            A mesma dúvida respondida pelo LLM isolado (Sem RAG) e pelo LLM + RAG, com os mesmos
            prompts pedagógicos da sala.
          </CardDescription>
        </div>
        {result && (
          <Button
            type="button"
            size="sm"
            variant={highlightDiff ? 'default' : 'outline'}
            aria-pressed={highlightDiff}
            onClick={() => setHighlightDiff((prev) => !prev)}
          >
            <Highlighter className="size-3.5" aria-hidden="true" />
            Diff
          </Button>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <form
          className="grid gap-4 md:grid-cols-[1fr_7.5rem_8rem_auto] md:items-end"
          onSubmit={form.handleSubmit((values) => playground.mutate(values))}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pg-question">Dúvida do estudante</Label>
            <Textarea
              id="pg-question"
              rows={2}
              placeholder="Por que meu laço while nunca termina?"
              {...form.register('question')}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pg-topk">Top-K</Label>
            <Input
              id="pg-topk"
              type="number"
              min={1}
              max={RETRIEVAL_MAX_TOP_K}
              className="font-mono tabular-nums"
              {...form.register('topK', { valueAsNumber: true })}
            />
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
              {...form.register('minScore', { valueAsNumber: true })}
            />
          </div>
          <Button type="submit" disabled={playground.isPending}>
            {playground.isPending && <Spinner aria-hidden="true" />}
            {playground.isPending ? 'Gerando…' : 'Comparar'}
          </Button>
        </form>

        {playground.error && <Alert variant="destructive">{describeError(playground.error)}</Alert>}

        {result && (
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
              <header className="flex items-center justify-between gap-2 border-border border-b pb-2.5">
                <h4 className="font-semibold text-sm">Sem RAG</h4>
                <Badge variant="secondary" className="font-mono tabular-nums">
                  LLM {result.withoutRag.llmLatencyMs} ms
                </Badge>
              </header>
              <div className="typeset-chat">
                <p className="whitespace-pre-wrap text-sm leading-relaxed">
                  {result.withoutRag.answer}
                </p>
              </div>
            </section>

            <section className="flex flex-col gap-3 rounded-xl border border-primary/40 bg-card p-4">
              <header className="flex flex-wrap items-center justify-between gap-2 border-border border-b pb-2.5">
                <h4 className="font-semibold text-sm">Com RAG</h4>
                <div className="flex gap-1.5">
                  <Badge variant="secondary" className="font-mono tabular-nums">
                    RAG {result.withRag.ragLatencyMs} ms
                  </Badge>
                  <Badge variant="secondary" className="font-mono tabular-nums">
                    LLM {result.withRag.llmLatencyMs} ms
                  </Badge>
                </div>
              </header>
              <div className="typeset-chat">
                <HighlightedRagAnswer
                  ragAnswer={result.withRag.answer}
                  baselineAnswer={result.withoutRag.answer}
                  highlightDiff={highlightDiff}
                />
              </div>
              <div className="flex flex-col gap-2 border-border border-t pt-3">
                <div className="flex items-center justify-between gap-2">
                  <h5 className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
                    Trechos recuperados
                  </h5>
                  <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
                    {result.withRag.chunks.length}
                  </Badge>
                </div>
                <ChunkList chunks={result.withRag.chunks} />
              </div>
            </section>

            <p className="font-mono text-muted-foreground text-xs lg:col-span-2">
              Modelo: {result.model}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
