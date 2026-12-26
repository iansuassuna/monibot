'use client'

import type { PlaygroundResponse, RetrievedChunk } from '@monibot/types'
import { CircleAlert, Highlighter } from 'lucide-react'
import type { ReactNode } from 'react'
import { RagSourceCard } from '@/components/domain/rag-source-card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { diffAnswer } from '@/lib/answer-diff'

interface PlaygroundResultProps {
  result: PlaygroundResponse
  diffShown: boolean
  onToggleDiff: () => void
}

function Latency({ label, ms }: { label: string; ms: number }) {
  return (
    <span className="whitespace-nowrap font-mono text-muted-foreground text-xs tabular-nums">
      {label} <span className="font-medium text-foreground">{ms} ms</span>
    </span>
  )
}

function Answer({ children }: { children: ReactNode }) {
  return (
    <p data-slot="playground-answer" className="whitespace-pre-wrap break-words text-sm/relaxed">
      {children}
    </p>
  )
}

function HighlightedAnswer({ answer, baseline }: { answer: string; baseline: string }) {
  let offset = 0
  return diffAnswer(answer, baseline).map((segment) => {
    const key = offset
    offset += segment.text.length
    return segment.highlighted ? (
      <mark
        key={key}
        className="-mx-0.5 rounded-sm bg-diff-highlight px-0.5 text-diff-highlight-fg"
      >
        {segment.text}
      </mark>
    ) : (
      <span key={key}>{segment.text}</span>
    )
  })
}

function NoSources({ children }: { children: ReactNode }) {
  return (
    <p className="mt-auto flex items-center gap-2 rounded-lg border border-border border-dashed p-3 text-[13px] text-muted-foreground">
      <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
      {children}
    </p>
  )
}

function Sources({ chunks }: { chunks: RetrievedChunk[] }) {
  if (chunks.length === 0) {
    return <NoSources>Nenhum trecho acima do score mínimo.</NoSources>
  }
  return (
    <div className="@container mt-auto">
      <div className="grid gap-2 @md:grid-cols-2">
        {chunks.map((chunk, index) => (
          <RagSourceCard
            key={chunk.chunkId}
            index={index + 1}
            documentTitle={chunk.documentTitle}
            section={chunk.metadata.section}
            score={chunk.score}
            excerpt={chunk.content}
            isCode={chunk.metadata.isCode}
            density="compact"
            scorePrecision={3}
            // In half a card, the score goes below a long title instead of squeezing it.
            className="min-w-0 *:first:flex-wrap"
          />
        ))}
      </div>
    </div>
  )
}

/** The answers of both RAG conditions side by side, with an optional highlight of what differs. */
export function PlaygroundResult({ result, diffShown, onToggleDiff }: PlaygroundResultProps) {
  const { withoutRag, withRag, model } = result

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 break-words font-mono text-muted-foreground text-xs">
          Modelo: {model}
        </p>
        <Button
          type="button"
          size="sm"
          variant={diffShown ? 'default' : 'outline'}
          aria-pressed={diffShown}
          onClick={onToggleDiff}
        >
          <Highlighter className="size-3.5" aria-hidden="true" />
          Diff
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-background p-4">
          <header className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-[15px]">LLM puro</h3>
            <Badge variant="secondary" className="rounded-full">
              Sem RAG
            </Badge>
            <div className="ml-auto flex gap-3">
              <Latency label="LLM" ms={withoutRag.llmLatencyMs} />
            </div>
          </header>
          <Answer>{withoutRag.answer}</Answer>
          <NoSources>Sem fontes do material</NoSources>
        </section>

        <section className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-background p-4">
          <header className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-[15px]">LLM + RAG</h3>
            <Badge className="rounded-full bg-accent text-accent-foreground">Com RAG</Badge>
            <div className="ml-auto flex gap-3">
              <Latency label="RAG" ms={withRag.ragLatencyMs} />
              <Latency label="LLM" ms={withRag.llmLatencyMs} />
            </div>
          </header>
          <Answer>
            {diffShown ? (
              <HighlightedAnswer answer={withRag.answer} baseline={withoutRag.answer} />
            ) : (
              withRag.answer
            )}
          </Answer>
          <Sources chunks={withRag.chunks} />
        </section>
      </div>
    </div>
  )
}
