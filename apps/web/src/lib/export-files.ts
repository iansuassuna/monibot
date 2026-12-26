import type { EvaluationExportQuery } from '@monibot/types'

/** The files a researcher can download, of the whole study or of one session. */
export const EXPORT_FILES = [
  { label: 'Avaliações (CSV)', dataset: 'evaluations', format: 'csv' },
  { label: 'Interações (CSV)', dataset: 'interactions', format: 'csv' },
  { label: 'Interações (JSON)', dataset: 'interactions', format: 'json' },
  { label: 'Descartados (CSV)', dataset: 'discarded-turns', format: 'csv' },
  { label: 'Participantes (CSV)', dataset: 'participants', format: 'csv' },
] as const satisfies readonly (Pick<EvaluationExportQuery, 'dataset' | 'format'> & {
  label: string
})[]
