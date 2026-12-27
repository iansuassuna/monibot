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
import { type PipelineEntry, serviceLabel } from '@/lib/pipelines'
import { cn } from '@/lib/utils'

/** The list's `p-1`, kept between its edge and the row brought into view. */
const LIST_PADDING = 4

export interface PipelineGroup<Entry> {
  label?: string
  entries: readonly Entry[]
}

export interface PipelineListboxHandle {
  /** For ArrowDown in the search field above the list. */
  focus: () => void
}

interface PipelineListboxProps<Entry extends PipelineEntry> {
  ref?: Ref<PipelineListboxHandle>
  label: string
  groups: readonly PipelineGroup<Entry>[]
  selectedId: string | undefined
  onSelect: (entry: Entry) => void
  /** A few words on the right of the row, such as why it cannot be used. */
  noteOf?: (entry: Entry) => string | undefined
  disabled?: boolean
  className?: string
}

/**
 * Single-selection list of pipelines. It stays open beside the details, and the arrows select as
 * they move, so that a researcher can run through the list watching the values change.
 */
export function PipelineListbox<Entry extends PipelineEntry>({
  ref,
  label,
  groups,
  selectedId,
  onSelect,
  noteOf,
  disabled = false,
  className,
}: PipelineListboxProps<Entry>) {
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
        'group/listbox overflow-y-auto overscroll-contain p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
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
              const note = noteOf?.(entry)
              return (
                // biome-ignore lint/a11y/useFocusableInteractive: the list has the focus and names the option.
                // biome-ignore lint/a11y/useKeyWithClickEvents: the keys are handled by the list.
                <div
                  key={entry.id}
                  id={optionId(entry.id)}
                  role="option"
                  aria-selected={selected}
                  title={entry.name}
                  onClick={() => !disabled && onSelect(entry)}
                  className={cn(
                    'flex min-h-11 cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm',
                    selected ? 'bg-accent text-accent-foreground' : !disabled && 'hover:bg-muted'
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-1.5">
                      <span className={cn('truncate', selected && 'font-medium')}>
                        {entry.name}
                      </span>
                      <span className="shrink-0 text-xs tabular-nums opacity-75">
                        v{entry.version}
                      </span>
                    </span>
                    <span
                      className={cn('block truncate text-xs', !selected && 'text-muted-foreground')}
                    >
                      {entry.config.llmModel}, {serviceLabel(entry.config.llmProvider)}
                      {note && `. ${note}`}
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
