'use client'

import { Search } from 'lucide-react'
import type { Ref, RefObject } from 'react'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import type { ChoiceListboxHandle } from './choice-listbox'

/** Search above a list of choices. ArrowDown goes to the list; Enter never submits a form around it. */
export function ChoiceSearch({
  ref,
  label,
  placeholder,
  value,
  onChange,
  onEnter,
  listRef,
  disabled,
}: {
  ref?: Ref<HTMLInputElement>
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  onEnter?: () => void
  listRef: RefObject<ChoiceListboxHandle | null>
  disabled?: boolean
}) {
  return (
    <InputGroup className="bg-card">
      <InputGroupAddon align="inline-start">
        <Search className="size-3.5" aria-hidden="true" />
      </InputGroupAddon>
      <InputGroupInput
        ref={ref}
        className="md:text-[13px]"
        type="search"
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Enter') {
            event.preventDefault()
            onEnter?.()
          }
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            listRef.current?.focus()
          }
        }}
      />
    </InputGroup>
  )
}
