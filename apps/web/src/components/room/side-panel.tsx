'use client'

import { ArrowDown, BookOpen, ChevronDown, MessagesSquare } from 'lucide-react'
import { useId, useState } from 'react'
import { RagSourceCard } from '@/components/domain/rag-source-card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { ScrollArea } from '@/components/ui/scroll-area'
import { inlineActivityOf, sourceDetail } from '@/lib/labels'
import { cn } from '@/lib/utils'
import { conversationOf, useAgentStateStore } from '@/stores/agent-state-store'
import { AgentMessage } from './agent-message'
import { CalmThreeDots } from './calm-three-dots'
import { StudentMessage } from './student-message'
import { useTranscriptScroll } from './transcript-scroll'

const timeFormatter = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

function formatTurnTimestamp(epochMs: number): string {
  if (!Number.isFinite(epochMs) || epochMs <= 0) return '--:--'
  return timeFormatter.format(new Date(epochMs))
}

interface SidePanelProps {
  /** Opened by hand during the call: its content comes in from the side the panel is on. */
  arriving: boolean
}

/**
 * Live tutoring room side panel (Stitch Screen 6): top streaming transcript with `.typeset-chat`
 * bubbles and inline calm agent activity, plus bottom retrieved course-material sources once an
 * answer brings them. Until then nothing here may tell the student that sources could come.
 */
export function SidePanel({ arriving }: SidePanelProps) {
  const agentState = useAgentStateStore((state) => state.state)
  const settled = useAgentStateStore((state) => state.transcript)
  const studentSpeech = useAgentStateStore((state) => state.studentSpeech)
  const transcript = conversationOf({ transcript: settled, studentSpeech })
  const sources = useAgentStateStore((state) => state.sources)
  const sourcesShown = useAgentStateStore((state) => state.sourcesShown)
  const sourcesOpen = useAgentStateStore((state) => state.sourcesOpen)
  const toggleSources = useAgentStateStore((state) => state.toggleSources)
  const sourcesId = useId()
  const { content, away, jumpToLatest, followGrowth } = useTranscriptScroll()
  const isGrowing = transcript.some(
    ({ live, role }) => live && (role === 'student' || agentState === 'speaking')
  )
  const inlineActivity = useAgentStateStore(inlineActivityOf)
  // Reopening the panel should paint existing history immediately.
  const [history] = useState(() => new Set(transcript.map((entry) => entry.key)))
  const [knownSources, setKnownSources] = useState(sources)
  const duplicates = new Map<string, number>()

  return (
    <aside
      aria-label={sourcesShown ? 'Transcrição e fontes do material' : 'Transcrição'}
      className="flex min-h-0 min-w-0 flex-col overflow-hidden border-border border-t bg-card room-wide:border-t-0 room-wide:border-l text-card-foreground"
    >
      <div className={cn('flex min-h-0 flex-1 flex-col', arriving && 'panel-arrival')}>
        <section className="flex min-h-0 flex-[54] flex-col">
          <div className="flex h-11 shrink-0 items-center justify-between border-border border-b px-4">
            <h2 className="font-semibold text-[13px] text-foreground">Transcrição</h2>
            {away && (
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={jumpToLatest}
                aria-label="Ir para a última mensagem"
              >
                <ArrowDown aria-hidden="true" /> Última
              </Button>
            )}
            <Badge
              variant="outline"
              className="gap-1.5 border-transparent bg-transparent px-0 py-0 font-medium text-[11.5px] text-agent-searching-fg"
            >
              <span className="size-1.5 rounded-full bg-agent-searching-fg" aria-hidden="true" />
              Ao vivo
            </Badge>
          </div>

          <ScrollArea className="min-h-0 flex-1">
            <div className="flex min-h-full flex-col overflow-y-clip">
              <div
                ref={content}
                className="typeset-chat flex flex-1 flex-col gap-3 p-4"
                aria-live="polite"
                aria-relevant="additions text"
                // Read once, when who is speaking finishes, and not again at every word.
                aria-busy={isGrowing}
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
                  transcript.map((entry) => {
                    const time = formatTurnTimestamp(entry.at)
                    const arrival = !history.has(entry.key) && 'transcript-arrival'
                    if (entry.role === 'agent')
                      return (
                        <div
                          key={entry.key}
                          className={cn('flex flex-col items-start gap-1', arrival)}
                        >
                          <AgentMessage
                            text={entry.text}
                            caption={`MoniBot · ${time}`}
                            onGrow={followGrowth}
                          />
                        </div>
                      )
                    return (
                      <div
                        key={entry.key}
                        className={cn('flex flex-col items-end gap-1', arrival)}
                        // Read once, when it is final: before that it would talk over the student.
                        aria-hidden={entry.live}
                      >
                        <StudentMessage entry={entry} time={time} />
                      </div>
                    )
                  })
                )}

                {inlineActivity && (
                  <div
                    role="status"
                    aria-live="polite"
                    // The header's pill already says it, and a screen reader that repeats it here
                    // would talk over the student, into the microphone.
                    aria-hidden={agentState === 'listening'}
                    className="flex items-center gap-2 self-start rounded-xl border border-border bg-muted/80 px-3 py-2 text-[12.5px] text-muted-foreground"
                  >
                    <span>{inlineActivity}</span>
                    <span className="text-agent-searching-fg">
                      <CalmThreeDots />
                    </span>
                  </div>
                )}
              </div>
            </div>
          </ScrollArea>
        </section>

        {sourcesShown && (
          <section
            className={cn(
              'flex flex-col border-border border-t',
              sourcesOpen && 'min-h-0 flex-[46]'
            )}
          >
            <h2 className="shrink-0">
              <button
                type="button"
                aria-expanded={sourcesOpen}
                aria-controls={sourcesOpen ? sourcesId : undefined}
                onClick={() => {
                  // Shown again by hand, they are not new.
                  setKnownSources(sources)
                  toggleSources()
                }}
                className={cn(
                  'flex h-11 w-full items-center gap-2 px-4 font-semibold text-[13px] text-foreground outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset',
                  sourcesOpen && 'border-border border-b'
                )}
              >
                Fontes do material
                <Badge
                  variant="outline"
                  className="h-5 min-w-5 justify-center rounded-full border-border bg-muted px-1.5 font-mono text-[11px] font-medium text-foreground tabular-nums"
                >
                  {sources.length}
                </Badge>
                <span className="ml-auto flex items-center gap-1 font-medium text-[12.5px] text-muted-foreground">
                  {sourcesOpen ? 'Ocultar' : 'Mostrar'}
                  <ChevronDown
                    aria-hidden="true"
                    className={cn('size-4', !sourcesOpen && 'rotate-180')}
                  />
                </span>
              </button>
            </h2>

            {sourcesOpen && (
              <ScrollArea id={sourcesId} className="min-h-0 flex-1">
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
                      const identity = JSON.stringify([
                        source.documentTitle,
                        source.page,
                        source.excerpt,
                      ])
                      const occurrence = duplicates.get(identity) ?? 0
                      duplicates.set(identity, occurrence + 1)
                      return (
                        <RagSourceCard
                          key={`${identity}:${occurrence}`}
                          className={sources !== knownSources ? 'source-arrival' : undefined}
                          index={idx + 1}
                          documentTitle={source.documentTitle}
                          detail={sourceDetail(source)}
                          score={source.score}
                          excerpt={source.excerpt}
                          isCode={source.isCode}
                          density="compact"
                          copyable
                        />
                      )
                    })
                  )}
                </div>
              </ScrollArea>
            )}
          </section>
        )}
      </div>
    </aside>
  )
}
