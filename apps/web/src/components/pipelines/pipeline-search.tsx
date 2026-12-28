'use client'

import { Search } from 'lucide-react'
import type { RefObject } from 'react'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import type { PipelineListboxHandle } from './pipeline-listbox'

/** Search above a pipeline list. ArrowDown goes to the list; Enter never submits a form around it. */
export function PipelineSearch({
  value,
  onChange,
  listRef,
  disabled,
}: {
  value: string
  onChange: (value: string) => void
  listRef: RefObject<PipelineListboxHandle | null>
  disabled?: boolean
}) {
  return (
    <InputGroup className="bg-card">
      <InputGroupAddon align="inline-start">
        <Search className="size-3.5" aria-hidden="true" />
      </InputGroupAddon>
      <InputGroupInput
        className="md:text-[13px]"
        type="search"
        value={value}
        disabled={disabled}
        placeholder="Buscar nome ou modelo"
        aria-label="Buscar pipeline por nome ou modelo"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Enter') event.preventDefault()
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            listRef.current?.focus()
          }
        }}
      />
    </InputGroup>
  )
}
