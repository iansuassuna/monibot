import { STT_MODES, type SttMode } from '@monibot/types'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

const MODE_LABELS: Record<SttMode, string> = {
  batch: 'Após a fala',
  streaming: 'Ao vivo',
}

/** Students of the two modes see different things: the panel shows one or the other, never both. */
export function SttModeSelector({
  mode,
  onChange,
}: {
  mode: SttMode
  onChange: (mode: SttMode) => void
}) {
  return (
    <ToggleGroup
      type="single"
      value={mode}
      onValueChange={(value) => {
        const next = STT_MODES.find((known) => known === value)
        if (next) onChange(next)
      }}
      size="sm"
      spacing={1}
      className="border border-border bg-muted p-0.5"
      aria-label="Transcrição do aluno"
    >
      {STT_MODES.map((known) => (
        <ToggleGroupItem
          key={known}
          value={known}
          className="text-muted-foreground data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:ring-1 data-[state=on]:ring-foreground/10"
        >
          {MODE_LABELS[known]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
