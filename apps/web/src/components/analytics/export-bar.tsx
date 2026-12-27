import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { evaluationExportHref } from '@/hooks/queries/evaluations'
import { EXPORT_FILES } from '@/lib/export-files'

interface ExportBarProps {
  /** What is known so far; a count that did not load is left out. */
  counts: string[]
}

export function ExportBar({ counts }: ExportBarProps) {
  return (
    <section
      aria-label="Exportar dados"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-2.5"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="inline-flex items-center gap-2 font-medium text-sm">
          <Download className="size-4 text-muted-foreground" aria-hidden="true" />
          Exportar dados
        </h2>
        <p className="text-muted-foreground text-xs tabular-nums">{counts.join(' · ')}</p>
      </div>
      <ButtonGroup
        aria-label="Downloads"
        className="max-xl:flex-wrap max-xl:gap-2 max-xl:*:rounded-lg! max-xl:*:border!"
      >
        {EXPORT_FILES.map(({ label, dataset, format }) => (
          <Button
            key={label}
            asChild
            variant="outline"
            size="sm"
            className="text-xs duration-(--motion-hover) hover:duration-0 active:bg-primary/15"
          >
            <a href={evaluationExportHref({ dataset, format })} download>
              {label}
            </a>
          </Button>
        ))}
      </ButtonGroup>
    </section>
  )
}
