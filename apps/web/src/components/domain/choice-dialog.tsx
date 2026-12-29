'use client'

import { X } from 'lucide-react'
import { type ReactNode, type Ref, useMemo, useRef, useState } from 'react'
import { ChoiceListbox, type ChoiceListboxHandle } from '@/components/domain/choice-listbox'
import { ChoiceSearch } from '@/components/domain/choice-search'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { type Choice, findChoices } from '@/lib/choices'

/** What the dialog calls the things it lists. */
export interface ChoiceWords {
  /** Name of the list, such as "Modelos". */
  list: string
  searchLabel: string
  searchPlaceholder: string
  detailsLabel: string
  /** Under the search, while nothing is typed. */
  count: (total: number) => string
  noneChosen: string
  close: string
  use: string
}

interface ChoiceDialogProps<Option> {
  title: string
  description: string
  words: ChoiceWords
  choices: readonly Choice<Option>[]
  /** The one of the pipeline now, which may be outside the list. */
  inUse: string
  /** Under each name in the list. */
  hintOf: (choice: Choice<Option>) => string
  renderDetails: (choice: Choice<Option>) => ReactNode
  open: boolean
  onOpenChange: (open: boolean) => void
  onUse: (id: string) => void
}

/** Choosing by comparing. Nothing changes in the pipeline until it is confirmed. */
export function ChoiceDialog<Option>({
  open,
  onOpenChange,
  ...content
}: ChoiceDialogProps<Option>) {
  const searchRef = useRef<HTMLInputElement>(null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          searchRef.current?.focus()
        }}
        className="flex max-h-[calc(100dvh-1.5rem)] max-w-[calc(100%-1.5rem)] flex-col gap-0 p-0 shadow-xl sm:max-w-196"
      >
        <Chooser {...content} searchRef={searchRef} />
      </DialogContent>
    </Dialog>
  )
}

function Chooser<Option>({
  title,
  description,
  words,
  choices,
  inUse,
  hintOf,
  renderDetails,
  onUse,
  searchRef,
}: Omit<ChoiceDialogProps<Option>, 'open' | 'onOpenChange'> & {
  searchRef: Ref<HTMLInputElement>
}) {
  const listRef = useRef<ChoiceListboxHandle>(null)
  const [search, setSearch] = useState('')
  const [chosenId, setChosenId] = useState<string | undefined>(inUse)
  // Hundreds of entries, and the arrows render again at every key.
  const { listed, unlisted } = useMemo(
    () => findChoices(choices, search, inUse),
    [choices, search, inUse]
  )
  const shown = unlisted ? [...listed, unlisted] : listed
  const chosen = shown.find(({ id }) => id === chosenId) ?? (search.trim() ? shown[0] : undefined)

  return (
    <>
      <header className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-5">
        <div className="min-w-0">
          <DialogTitle className="font-semibold text-lg leading-6 tracking-tight">
            {title}
          </DialogTitle>
          <DialogDescription className="mt-0.5 text-muted-foreground text-xs">
            {description}
          </DialogDescription>
        </div>
        <DialogClose asChild>
          <Button type="button" variant="ghost" size="icon-sm">
            <X aria-hidden="true" />
            <span className="sr-only">{words.close}</span>
          </Button>
        </DialogClose>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-4 [scrollbar-width:thin] sm:px-6">
        <div className="grid grid-cols-[minmax(0,1fr)] overflow-hidden rounded-lg border sm:h-96 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex h-64 min-h-0 flex-col border-b sm:h-auto sm:border-r sm:border-b-0">
            <div className="px-2 pt-2 pb-1">
              <ChoiceSearch
                ref={searchRef}
                label={words.searchLabel}
                placeholder={words.searchPlaceholder}
                value={search}
                onChange={(value) => {
                  setSearch(value)
                  // Enter must never use one chosen before and now out of sight.
                  setChosenId(value.trim() ? undefined : inUse)
                }}
                onEnter={() => chosen && onUse(chosen.id)}
                listRef={listRef}
              />
              <p role="status" className="px-1 pt-1.5 text-muted-foreground text-xs tabular-nums">
                {choices.length > 0 && search.trim()
                  ? `${listed.length} de ${choices.length}`
                  : words.count(choices.length)}
              </p>
            </div>
            <ChoiceListbox
              ref={listRef}
              label={words.list}
              groups={[
                { entries: listed },
                { label: 'Fora da lista', entries: unlisted ? [unlisted] : [] },
              ]}
              nameOf={({ name }) => name}
              detailOf={hintOf}
              selectedId={chosen?.id}
              onSelect={({ id }) => setChosenId(id)}
              onConfirm={({ id }) => onUse(id)}
              className="min-h-0 flex-1"
            />
          </div>
          <section
            aria-label={words.detailsLabel}
            className="min-h-52 bg-accent/25 p-3 sm:min-h-0 sm:overflow-y-auto sm:px-4.5 sm:py-4"
          >
            {chosen ? (
              renderDetails(chosen)
            ) : (
              <p className="text-muted-foreground text-xs">{words.noneChosen}</p>
            )}
          </section>
        </div>
      </div>

      <footer className="mx-4 flex justify-end gap-2.5 border-t py-3 sm:mx-6 sm:pb-4">
        <DialogClose asChild>
          <Button type="button" variant="outline" className="px-3 text-[13px]">
            Cancelar
          </Button>
        </DialogClose>
        <Button
          type="button"
          disabled={!chosen}
          onClick={() => chosen && onUse(chosen.id)}
          className="px-3 text-[13px]"
        >
          {words.use}
        </Button>
      </footer>
    </>
  )
}
