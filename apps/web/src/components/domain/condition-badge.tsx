export interface ConditionMeta {
  key: 'rag-avatar' | 'rag-audio' | 'llm-avatar' | 'llm-audio'
  label: string
  shortLabel: string
  swatchClassName: string
  colorVar: string
}

/**
 * Maps a `(ragEnabled, avatarEnabled)` cell of the 2x2 factorial design to its fixed
 * CVD-validated `--chart-1..4` swatch token and pt-BR label. Researcher UI only.
 */
export function getConditionMeta(ragEnabled: boolean, avatarEnabled: boolean): ConditionMeta {
  if (ragEnabled && avatarEnabled) {
    return {
      key: 'rag-avatar',
      label: 'RAG + Avatar',
      shortLabel: 'RAG+Av',
      swatchClassName: 'bg-chart-1',
      colorVar: 'var(--chart-1)',
    }
  }
  if (ragEnabled && !avatarEnabled) {
    return {
      key: 'rag-audio',
      label: 'RAG + Só áudio',
      shortLabel: 'RAG+Áud',
      swatchClassName: 'bg-chart-2',
      colorVar: 'var(--chart-2)',
    }
  }
  if (!ragEnabled && avatarEnabled) {
    return {
      key: 'llm-avatar',
      label: 'Sem RAG + Avatar',
      shortLabel: 'SR+Av',
      swatchClassName: 'bg-chart-3',
      colorVar: 'var(--chart-3)',
    }
  }
  return {
    key: 'llm-audio',
    label: 'Sem RAG + Só áudio',
    shortLabel: 'SR+Áud',
    swatchClassName: 'bg-chart-4',
    colorVar: 'var(--chart-4)',
  }
}
