import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { evaluationExportHref } from '@/hooks/queries/evaluations'

const EXPORTS = [
  {
    label: 'Avaliações (CSV)',
    href: evaluationExportHref({ dataset: 'evaluations', format: 'csv' }),
  },
  {
    label: 'Interações (CSV)',
    href: evaluationExportHref({ dataset: 'interactions', format: 'csv' }),
  },
  {
    label: 'Interações (JSON)',
    href: evaluationExportHref({ dataset: 'interactions', format: 'json' }),
  },
  {
    label: 'Descartados (CSV)',
    href: evaluationExportHref({ dataset: 'discarded-turns', format: 'csv' }),
  },
  {
    label: 'Participantes (CSV)',
    href: evaluationExportHref({ dataset: 'participants', format: 'csv' }),
  },
] as const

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
        {EXPORTS.map((item) => (
          <Button key={item.href} asChild variant="outline" size="sm" className="text-xs">
            <a href={item.href} download>
              {item.label}
            </a>
          </Button>
        ))}
      </ButtonGroup>
    </section>
  )
}
