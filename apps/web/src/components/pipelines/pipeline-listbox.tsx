'use client'

import type { ComponentProps } from 'react'
import { ChoiceListbox } from '@/components/domain/choice-listbox'
import { ChoiceSearch } from '@/components/domain/choice-search'
import { modelLabel, type PipelineEntry, summarize } from '@/lib/pipelines'

type PipelineListboxProps<Entry extends PipelineEntry> = Omit<
  ComponentProps<typeof ChoiceListbox<Entry>>,
  'nameOf' | 'detailOf' | 'label'
> & {
  /** A few words before the model, where they are never cut, such as why it cannot be used. */
  noteOf?: (entry: Entry) => string | undefined
}

export function PipelineListbox<Entry extends PipelineEntry>({
  noteOf,
  ...props
}: PipelineListboxProps<Entry>) {
  const detailOf = (entry: Entry) => {
    const { llm } = summarize(entry)
    const parts = [noteOf?.(entry), modelLabel(llm.model), llm.service]
    return parts.filter(Boolean).join(' · ')
  }
  return (
    <ChoiceListbox {...props} label="Pipelines" nameOf={({ name }) => name} detailOf={detailOf} />
  )
}

export function PipelineSearch(
  props: Omit<ComponentProps<typeof ChoiceSearch>, 'label' | 'placeholder'>
) {
  return (
    <ChoiceSearch
      {...props}
      label="Buscar pipeline por nome ou modelo"
      placeholder="Buscar nome ou modelo"
    />
  )
}
