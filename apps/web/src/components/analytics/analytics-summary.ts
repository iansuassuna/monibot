import type { MetricSummary, SessionParticipant } from '@monibot/types'

export const STATISTICS = [
  { key: 'mean', label: 'Média', shortLabel: 'Média' },
  { key: 'p50', label: 'Mediana (p50)', shortLabel: 'p50' },
  { key: 'p95', label: 'p95', shortLabel: 'p95' },
] as const satisfies readonly { key: keyof MetricSummary; label: string; shortLabel: string }[]

export type Statistic = (typeof STATISTICS)[number]

/** The no-break space keeps a count and its noun on the same line. */
export const plural = (count: number, one: string, many: string) =>
  `${count}\u00a0${count === 1 ? one : many}`

/**
 * Distinct accounts that joined a call, researchers included. A deleted account leaves one entry
 * per session with nothing to tell accounts apart, so those entries are counted separately.
 */
export function countCallAccounts(participants: readonly SessionParticipant[]) {
  const accounts = new Set<string>()
  let deletedEntries = 0
  for (const { userId } of participants) {
    if (userId === null) deletedEntries += 1
    else accounts.add(userId)
  }
  return { accounts: accounts.size, deletedEntries }
}

/** `null` while the participants are not loaded: unknown is not 0. */
export function describeCallAccounts(participants: readonly SessionParticipant[] | undefined) {
  if (!participants) return null
  const { accounts, deletedEntries } = countCallAccounts(participants)
  const known = `${plural(accounts, 'conta', 'contas')} nas chamadas`
  if (deletedEntries === 0) return known
  return `${known} + ${plural(deletedEntries, 'entrada de conta apagada', 'entradas de contas apagadas')}`
}

/** Where a value falls on a scale, as a percentage of its length. */
export function scalePercent(value: number, [min, max]: readonly [number, number]) {
  return Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100))
}

/** `null` with a single turn: the API sends 0, which would read as "no variation". */
export function latencyStdDev(summary: MetricSummary, turnCount: number) {
  return turnCount > 1 ? summary.stdDev : null
}
