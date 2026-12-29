'use client'

import { Check } from 'lucide-react'
import {
  type KeyboardEvent,
  type Ref,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from 'react'
import { cn } from '@/lib/utils'

/** The list's `p-1`, kept between its edge and the row brought into view. */
const LIST_PADDING = 4

export interface ChoiceGroup<Entry> {
  label?: string
  entries: readonly Entry[]
}

export interface ChoiceListboxHandle {
  /** For ArrowDown in the search field above the list. */
  focus: () => void
}

interface ChoiceListboxProps<Entry extends { id: string }> {
  ref?: Ref<ChoiceListboxHandle>
  label: string
  groups: readonly ChoiceGroup<Entry>[]
  nameOf: (entry: Entry) => string
  /** Under the name: what most tells the entries apart. */
  detailOf: (entry: Entry) => string
  selectedId: string | undefined
  onSelect: (entry: Entry) => void
  /** Enter or a double click, where choosing is not yet using. */
  onConfirm?: (entry: Entry) => void
  disabled?: boolean
  className?: string
}

/**
 * Single-selection list. It stays open beside the details, and the arrows select as they move, so
 * that a researcher can run through the list watching the values change.
 */
export function ChoiceListbox<Entry extends { id: string }>({
  ref,
  label,
  groups,
  nameOf,
  detailOf,
  selectedId,
  onSelect,
  onConfirm,
  disabled = false,
  className,
}: ChoiceListboxProps<Entry>) {
  const listRef = useRef<HTMLDivElement>(null)
  const baseId = useId()
  const optionId = (id: string) => `${baseId}-${id}`
  const entries = groups.flatMap((group) => group.entries)
  const selectedIndex = entries.findIndex((entry) => entry.id === selectedId)

  useImperativeHandle(ref, () => ({ focus: () => listRef.current?.focus() }))

  // Scrolls the list alone: `scrollIntoView` would also move the dialog or the page around it.
  useLayoutEffect(() => {
    const list = listRef.current
    const option = list?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (!list || !option || selectedId === undefined) return
    const box = list.getBoundingClientRect()
    const row = option.getBoundingClientRect()
    const above = box.top + LIST_PADDING - row.top
    const below = row.bottom - (box.bottom - LIST_PADDING)
    if (above > 0) list.scrollTop -= above
    else if (below > 0) list.scrollTop += below
  }, [selectedId])

  const onKeyDown = (event: KeyboardEvent) => {
    if (disabled || event.metaKey || event.ctrlKey || event.altKey) return
    const selected = entries[selectedIndex]
    if (event.key === 'Enter' && onConfirm && selected) {
      event.preventDefault()
      return onConfirm(selected)
    }
    const last = entries.length - 1
    const targets: Record<string, number> = {
      ArrowDown: Math.min(selectedIndex + 1, last),
      ArrowUp: selectedIndex < 0 ? last : Math.max(selectedIndex - 1, 0),
      Home: 0,
      End: last,
    }
    const target = targets[event.key]
    if (target === undefined) return
    event.preventDefault()
    const entry = entries[target]
    if (entry && target !== selectedIndex) onSelect(entry)
  }

  return (
    <div
      ref={listRef}
      role="listbox"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-disabled={disabled}
      aria-activedescendant={
        selectedIndex >= 0 && selectedId !== undefined ? optionId(selectedId) : undefined
      }
      onKeyDown={onKeyDown}
      onFocus={({ currentTarget }) => {
        // Reached with the keyboard, it may be behind the footer of a low dialog.
        if (currentTarget.matches(':focus-visible')) {
          currentTarget.scrollIntoView({ block: 'nearest' })
        }
      }}
      className={cn(
        'group/listbox overflow-y-auto overscroll-contain p-1 px-2 outline-none [scrollbar-width:thin] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
        className
      )}
    >
      {groups
        .filter((group) => group.entries.length > 0)
        .map((group, index) => (
          // biome-ignore lint/a11y/useSemanticElements: a listbox only accepts groups and options.
          <div key={group.label ?? index} role="group" aria-label={group.label}>
            {group.label && (
              <p aria-hidden="true" className="px-2 pt-2 pb-1 text-muted-foreground text-xs">
                {group.label}
              </p>
            )}
            {group.entries.map((entry) => {
              const selected = entry.id === selectedId
              const name = nameOf(entry)
              return (
                // biome-ignore lint/a11y/useFocusableInteractive: the list has the focus and names the option.
                // biome-ignore lint/a11y/useKeyWithClickEvents: the keys are handled by the list.
                <div
                  key={entry.id}
                  id={optionId(entry.id)}
                  role="option"
                  aria-selected={selected}
                  title={name}
                  onClick={() => !disabled && onSelect(entry)}
                  onDoubleClick={() => !disabled && onConfirm?.(entry)}
                  className={cn(
                    'flex min-h-13 items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] leading-[18px] transition-colors duration-100',
                    disabled ? 'cursor-not-allowed' : 'cursor-pointer',
                    selected
                      ? 'bg-accent/70 text-accent-foreground'
                      : !disabled && 'hover:bg-muted/60'
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className={cn('block truncate font-medium', selected && 'text-primary')}>
                      {name}
                    </span>
                    <span
                      className={cn(
                        'mt-0.5 block truncate text-xs leading-4',
                        !selected && 'text-muted-foreground'
                      )}
                    >
                      {detailOf(entry)}
                    </span>
                  </span>
                  <Check
                    aria-hidden="true"
                    className={cn('size-4 shrink-0 text-primary', !selected && 'invisible')}
                  />
                </div>
              )
            })}
          </div>
        ))}
    </div>
  )
}
