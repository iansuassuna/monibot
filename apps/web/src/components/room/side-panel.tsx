'use client'

import type { AgentSource, AgentState } from '@monibot/types'
import { BookOpen, MessagesSquare } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { RagSourceCard } from '@/components/domain/rag-source-card'
import { Badge } from '@/components/ui/badge'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { ScrollArea } from '@/components/ui/scroll-area'
import { sourceDetail } from '@/lib/labels'
import { cn } from '@/lib/utils'
import { useAgentStateStore } from '@/stores/agent-state-store'

const INLINE_ACTIVITY_LABELS: Partial<Record<AgentState, string>> = {
  understanding: 'Entendendo sua pergunta…',
  searching_rag: 'Consultando o material…',
  thinking: 'Pensando na explicação…',
}

const timeFormatter = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

function formatTurnTimestamp(epochMs: number): string {
  if (!Number.isFinite(epochMs) || epochMs <= 0) return '--:--'
  return timeFormatter.format(new Date(epochMs))
}

/**
 * Keys without the score, which changes with each question: the same excerpt stays the same card.
 * Excerpts are cut, so two chunks of one answer can look alike; the count tells them apart.
 */
function sourceKeys(sources: AgentSource[]): string[] {
  const seen = new Map<string, number>()
  return sources.map(({ documentTitle, page, excerpt }) => {
    const key = `${documentTitle}:${page ?? ''}:${excerpt}`
    const count = seen.get(key) ?? 0
    seen.set(key, count + 1)
    return `${key}:${count}`
  })
}

function CalmThreeDots() {
  return (
    <svg
      width="20"
      height="8"
      viewBox="0 0 20 8"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle
        cx="3"
        cy="4"
        r="2"
        fill="currentColor"
        className="animate-pulse motion-reduce:animate-none"
      />
      <circle
        cx="10"
        cy="4"
        r="2"
        fill="currentColor"
        className="animate-pulse [animation-delay:220ms] motion-reduce:animate-none"
      />
      <circle
        cx="17"
        cy="4"
        r="2"
        fill="currentColor"
        className="animate-pulse [animation-delay:440ms] motion-reduce:animate-none"
      />
    </svg>
  )
}

/**
 * Live tutoring room side panel (Stitch Screen 6): top streaming transcript with `.typeset-chat`
 * bubbles and inline calm agent activity, plus bottom retrieved course-material sources once an
 * answer brings them. Until then nothing here may tell the student that sources could come.
 */
export function SidePanel() {
  const agentState = useAgentStateStore((state) => state.state)
  const transcript = useAgentStateStore((state) => state.transcript)
  const sources = useAgentStateStore((state) => state.sources)
  const sourcesShown = useAgentStateStore((state) => state.sourcesShown)
  const endRef = useRef<HTMLDivElement>(null)
  const inlineActivity = INLINE_ACTIVITY_LABELS[agentState]

  // `@starting-style` runs on every mount, and opening the panel mounts it again: what it opens with
  // must not arrive a second time.
  const [turnsAtOpening] = useState(transcript.length)
  const [answer, setAnswer] = useState({ sources, previous: sources })
  if (answer.sources !== sources) setAnswer({ sources, previous: answer.sources })
  // A source that stays gets no arrival class: a new position moves its node, which would replay it.
  const keysBefore = new Set(sourceKeys(answer.previous))
  const keys = sourceKeys(sources)

  // Scrolling the DOM is a sync with an external system, respecting prefers-reduced-motion.
  useEffect(() => {
    if (transcript.length === 0 && !inlineActivity) return
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    endRef.current?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'end',
    })
  }, [transcript.length, inlineActivity])

  return (
    <aside
      aria-label={sourcesShown ? 'Transcrição e fontes do material' : 'Transcrição'}
      className="flex min-h-0 min-w-0 flex-col overflow-hidden border-border border-t bg-card room-wide:border-t-0 room-wide:border-l text-card-foreground"
    >
      <section className="flex min-h-0 flex-[54] flex-col">
        <div className="flex h-11 shrink-0 items-center justify-between border-border border-b px-4">
          <h2 className="font-semibold text-[13px] text-foreground">Transcrição</h2>
          <Badge
            variant="outline"
            className="gap-1.5 border-transparent bg-transparent px-0 py-0 font-medium text-[11.5px] text-agent-searching-fg"
          >
            <span className="size-1.5 rounded-full bg-agent-searching-fg" aria-hidden="true" />
            Ao vivo
          </Badge>
        </div>

        <ScrollArea className="min-h-0 flex-1">
          <div
            className="typeset-chat flex min-h-full flex-col gap-3 p-4"
            aria-live="polite"
            aria-relevant="additions text"
          >
            {transcript.length === 0 && !inlineActivity ? (
              <Empty className="my-auto border py-8">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <MessagesSquare aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>Conversa pronta</EmptyTitle>
                  <EmptyDescription>
                    Faça sua pergunta em voz alta. A conversa aparece aqui.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              transcript.map((entry, position) => {
                const isStudent = entry.role === 'student'
                const speakerLabel = isStudent ? 'Você' : 'MoniBot'
                return (
                  <div
                    key={entry.id}
                    className={cn(
                      'flex flex-col gap-1',
                      isStudent ? 'items-end' : 'items-start',
                      position >= turnsAtOpening && 'stream-turn-enter'
                    )}
                  >
                    <div
                      className={cn(
                        'break-words rounded-2xl px-3.5 py-2.5 text-[13px] leading-[1.6]',
                        isStudent
                          ? 'max-w-[88%] rounded-br-sm bg-primary text-primary-foreground'
                          : 'max-w-[92%] rounded-bl-sm border border-border bg-muted text-foreground'
                      )}
                    >
                      {entry.text}
                    </div>
                    <span
                      className={cn(
                        'font-mono text-[11px] text-muted-foreground tabular-nums',
                        isStudent ? 'pr-1' : 'pl-1'
                      )}
                    >
                      {speakerLabel} · {formatTurnTimestamp(entry.at)}
                    </span>
                  </div>
                )
              })
            )}

            {inlineActivity && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-2 self-start rounded-xl border border-border bg-muted/80 px-3 py-2 text-[12.5px] text-muted-foreground"
              >
                <span>{inlineActivity}</span>
                <span className="text-agent-searching-fg">
                  <CalmThreeDots />
                </span>
              </div>
            )}

            <div ref={endRef} />
          </div>
        </ScrollArea>
      </section>

      {sourcesShown && (
        <section className="flex min-h-0 flex-[46] flex-col border-border border-t">
          <div className="flex h-11 shrink-0 items-center justify-between border-border border-b px-4">
            <div className="flex items-center gap-2">
              <h2 className="font-semibold text-[13px] text-foreground">Fontes do material</h2>
              <Badge
                variant="outline"
                className="h-5 min-w-5 justify-center rounded-full border-border bg-muted px-1.5 font-mono text-[11px] font-medium text-foreground tabular-nums"
              >
                {sources.length}
              </Badge>
            </div>
          </div>

          <ScrollArea className="min-h-0 flex-1">
            <div className="flex flex-col gap-3 p-3.5">
              {sources.length === 0 ? (
                <Empty className="border py-6">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <BookOpen aria-hidden="true" />
                    </EmptyMedia>
                    <EmptyDescription className="text-xs">
                      Os trechos consultados pelo MoniBot aparecem aqui durante a resposta.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                sources.map((source, idx) => {
                  const key = keys[idx] ?? ''
                  return (
                    <div key={key} className={cn(!keysBefore.has(key) && 'rag-card-enter')}>
                      <RagSourceCard
                        index={idx + 1}
                        documentTitle={source.documentTitle}
                        detail={sourceDetail(source)}
                        score={source.score}
                        excerpt={source.excerpt}
                        isCode={source.isCode}
                        density="compact"
                        copyable
                      />
                    </div>
                  )
                })
              )}
            </div>
          </ScrollArea>
        </section>
      )}
    </aside>
  )
}
