'use client'

import type { PipelineVersion } from '@monibot/types'
import { ArrowUpRight } from 'lucide-react'
import Link from 'next/link'
import { type Ref, useRef } from 'react'
import {
  PipelineListbox,
  type PipelineListboxHandle,
} from '@/components/pipelines/pipeline-listbox'
import { PipelineSearch } from '@/components/pipelines/pipeline-search'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { usePipelines } from '@/hooks/queries/pipelines'
import { describeError } from '@/lib/errors'
import { PIPELINE_MANAGEMENT_ENABLED, PIPELINE_MANAGEMENT_HREF } from '@/lib/pipeline-management'
import { filterPipelines, type PipelineEntry, UNAVAILABLE_REASONS } from '@/lib/pipelines'
import { useSessionDraftStore } from '@/stores/session-draft-store'
import { PipelineDetails } from './pipeline-details'

/** Why the shown pipeline cannot be used to create a session, or undefined when it can. */
export function pipelineProblem(
  selected: PipelineEntry | undefined,
  catalog: readonly PipelineVersion[] | undefined,
  search: string
): string | undefined {
  if (!selected) {
    const byDefault = catalog?.find(({ isDefault }) => isDefault)
    return byDefault && byDefault.availability !== 'available'
      ? `A pipeline padrão está indisponível. ${UNAVAILABLE_REASONS[byDefault.availability]}`
      : 'Escolha uma pipeline.'
  }
  if (!catalog) return 'Ainda não foi possível confirmar se esta pipeline está disponível.'
  const current = catalog.find(({ id }) => id === selected.id)
  if (!current) return 'Esta versão saiu do catálogo. Escolha outra para criar a sessão.'
  if (current.availability !== 'available') return UNAVAILABLE_REASONS[current.availability]
  if (filterPipelines([current], search).length === 0) {
    return 'A pipeline escolhida está fora da busca. Limpe a busca ou escolha outra da lista.'
  }
  return undefined
}

interface PipelinePickerProps {
  pipelines: ReturnType<typeof usePipelines>
  selected: PipelineEntry | undefined
  problem: string | undefined
  /** The researcher tried to create the session with the problem still there. */
  showProblem: boolean
  disabled: boolean
  manageRef: Ref<HTMLAnchorElement>
}

export function PipelinePicker({
  pipelines,
  selected,
  problem,
  showProblem,
  disabled,
  manageRef,
}: PipelinePickerProps) {
  const listRef = useRef<PipelineListboxHandle>(null)
  const search = useSessionDraftStore((state) => state.pipelineSearch)
  const ragEnabled = useSessionDraftStore((state) => state.condition?.ragEnabled)
  const edit = useSessionDraftStore((state) => state.edit)
  const setManaging = useSessionDraftStore((state) => state.setManagingPipelines)
  const catalog = pipelines.data
  const matches = filterPipelines(catalog ?? [], search)
  const isFiltered = search.trim() !== ''

  return (
    <section aria-labelledby="pipeline-label" className="flex flex-col gap-1.5">
      <div className="flex min-h-5 items-baseline justify-between gap-3">
        <h3 id="pipeline-label" className="font-medium text-sm">
          Pipeline
          {catalog && (
            <span
              role="status"
              className="ml-1.5 font-normal text-muted-foreground text-xs tabular-nums"
            >
              {isFiltered ? `${matches.length} de ${catalog.length}` : catalog.length}
            </span>
          )}
        </h3>
        {PIPELINE_MANAGEMENT_ENABLED && (
          <Link
            ref={manageRef}
            href={PIPELINE_MANAGEMENT_HREF}
            aria-disabled={disabled}
            onNavigate={(event) => (disabled ? event.preventDefault() : setManaging(true))}
            className="inline-flex items-center gap-1 rounded-sm font-medium text-primary text-xs outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            Gerenciar pipelines
            <ArrowUpRight aria-hidden="true" className="size-3.5" />
          </Link>
        )}
      </div>

      <div className="grid overflow-hidden rounded-lg border grid-cols-[minmax(0,1fr)] sm:h-88 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex h-44 min-h-0 flex-col border-b sm:h-auto sm:border-r sm:border-b-0">
          <div className="border-b p-2">
            <PipelineSearch
              value={search}
              onChange={(pipelineSearch) => edit({ pipelineSearch })}
              listRef={listRef}
              disabled={disabled || !catalog}
            />
          </div>
          {catalog && matches.length > 0 ? (
            <PipelineListbox
              ref={listRef}
              label="Pipelines"
              groups={[{ entries: matches }]}
              selectedId={selected?.id}
              onSelect={(pipeline) => edit({ pipeline })}
              noteOf={({ availability }) =>
                availability === 'available' ? undefined : 'Indisponível'
              }
              disabled={disabled}
              className="min-h-0 flex-1"
            />
          ) : (
            <div className="flex min-h-0 flex-1 flex-col items-start gap-2 overflow-y-auto p-3 text-muted-foreground text-xs">
              {pipelines.isPending ? (
                <>
                  <span className="sr-only">Carregando as pipelines</span>
                  <Skeleton className="h-9 w-full" />
                  <Skeleton className="h-9 w-full" />
                </>
              ) : !catalog ? (
                <>
                  <p role="alert">
                    Não foi possível carregar as pipelines. {describeError(pipelines.error)}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pipelines.isFetching}
                    onClick={() => pipelines.refetch()}
                  >
                    Tentar novamente
                  </Button>
                </>
              ) : catalog.length === 0 ? (
                <p>O servidor não oferece nenhuma pipeline.</p>
              ) : (
                <>
                  <p>Nenhuma pipeline com “{search.trim()}”.</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={disabled}
                    onClick={() => edit({ pipelineSearch: '' })}
                  >
                    Limpar busca
                  </Button>
                </>
              )}
            </div>
          )}
        </div>

        <section
          aria-label="Configuração da pipeline"
          className="min-h-72 bg-muted/30 p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:min-h-0 sm:overflow-y-auto"
        >
          {selected ? (
            <PipelineDetails pipeline={selected} ragEnabled={ragEnabled} />
          ) : (
            <p className="text-muted-foreground text-xs">
              Escolha uma pipeline para ver a configuração.
            </p>
          )}
        </section>
      </div>

      {/* Always one line high, so that a message moves nothing. */}
      <p
        role="status"
        className={`min-h-4 text-xs ${showProblem ? 'text-destructive' : 'text-warning-ink'}`}
      >
        {(selected || showProblem || catalog?.some(({ isDefault }) => isDefault)) &&
        !pipelines.isPending
          ? problem
          : undefined}
      </p>
    </section>
  )
}
