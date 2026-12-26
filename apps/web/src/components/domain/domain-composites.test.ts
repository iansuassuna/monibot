import { describe, expect, test } from 'bun:test'
import { AGENT_STATES } from '@monibot/types'
import { formatAgentStateText, getAgentStateVisual } from './agent-state-pill'
import { formatSimilarityScore, getSimilarityTier } from './rag-source-card'

describe('getSimilarityTier', () => {
  test('classifies high cosine similarity from 0.45 inclusive up to 1 and above', () => {
    expect(getSimilarityTier(0.45)).toEqual({
      tier: 'high',
      symbol: '●',
      label: 'Alta',
      badgeClassName: 'bg-sim-high-bg text-sim-high-fg border-sim-high-fg/25',
    })
    expect(getSimilarityTier(1)).toMatchObject({ tier: 'high', symbol: '●', label: 'Alta' })
    expect(getSimilarityTier(1.02)).toMatchObject({ tier: 'high', symbol: '●', label: 'Alta' })
  })

  test('classifies moderate cosine similarity from 0.35, the default retrieval floor, to below 0.45', () => {
    expect(getSimilarityTier(0.449)).toEqual({
      tier: 'moderate',
      symbol: '◐',
      label: 'Média',
      badgeClassName: 'bg-sim-moderate-bg text-sim-moderate-fg border-sim-moderate-fg/25',
    })
    expect(getSimilarityTier(0.35)).toMatchObject({
      tier: 'moderate',
      symbol: '◐',
      label: 'Média',
    })
  })

  test('classifies low cosine similarity below 0.35 and degrades non-finite scores safely', () => {
    expect(getSimilarityTier(0.349)).toEqual({
      tier: 'low',
      symbol: '▲',
      label: 'Baixa',
      badgeClassName: 'bg-sim-low-bg text-sim-low-fg border-sim-low-fg/25',
    })
    expect(getSimilarityTier(0)).toMatchObject({ tier: 'low', symbol: '▲', label: 'Baixa' })
    expect(getSimilarityTier(-0.1)).toMatchObject({ tier: 'low', symbol: '▲', label: 'Baixa' })
    expect(getSimilarityTier(Number.NaN)).toMatchObject({
      tier: 'low',
      symbol: '▲',
      label: 'Baixa',
    })
    expect(getSimilarityTier(Number.POSITIVE_INFINITY)).toMatchObject({
      tier: 'low',
      symbol: '▲',
      label: 'Baixa',
    })
  })
})

describe('formatSimilarityScore', () => {
  test('formats scores to 2 or 3 decimal places and clamps non-finite values to zero', () => {
    expect(formatSimilarityScore(0.914, 2)).toBe('0.91')
    expect(formatSimilarityScore(0.914, 3)).toBe('0.914')
    expect(formatSimilarityScore(0.85, 2)).toBe('0.85')
    expect(formatSimilarityScore(0.85, 3)).toBe('0.850')
    expect(formatSimilarityScore(Number.NaN, 2)).toBe('0.00')
    expect(formatSimilarityScore(Number.NaN, 3)).toBe('0.000')
  })
})

describe('AgentStatePill exhaustive state mapping', () => {
  test('maps all 6 canonical AgentState values to distinct pt-BR labels, semantic tokens, and indicators without throwing', () => {
    expect(AGENT_STATES).toHaveLength(6)

    const seenLabels = new Set<string>()
    for (const state of AGENT_STATES) {
      const visual = getAgentStateVisual(state)
      expect(visual.label.length).toBeGreaterThan(0)
      expect(visual.pillClassName).toContain('bg-agent-')
      expect(visual.pillClassName).toContain('text-agent-')
      expect(['none', 'spinner', 'waveform']).toContain(visual.activity)
      seenLabels.add(visual.label)
    }

    expect(seenLabels.size).toBe(6)
    expect(getAgentStateVisual('idle').label).toBe('Aguardando')
    expect(getAgentStateVisual('listening').label).toBe('Ouvindo')
    expect(getAgentStateVisual('understanding').label).toBe('Entendendo')
    expect(getAgentStateVisual('searching_rag').label).toBe('Consultando o material')
    expect(getAgentStateVisual('thinking').label).toBe('Pensando')
    expect(getAgentStateVisual('speaking').label).toBe('Falando')
  })

  test('renders optional MoniBot prefix cleanly across states', () => {
    expect(formatAgentStateText('searching_rag', false)).toBe('Consultando o material')
    expect(formatAgentStateText('searching_rag', true)).toBe('MoniBot: Consultando o material')
    expect(formatAgentStateText('understanding', true)).toBe('MoniBot: Entendendo')
  })

  test('renders calm joining state with spinner instead of Aguardando while MoniBot is still entering the room', () => {
    const visual = getAgentStateVisual('idle', true)
    expect(visual.label).toBe('Entrando…')
    expect(visual.activity).toBe('spinner')
    expect(visual.pillClassName).toContain('bg-agent-listening')
    expect(visual.pillClassName).toContain('text-agent-listening-fg')

    expect(formatAgentStateText('idle', false, true)).toBe('Entrando…')
    expect(formatAgentStateText('idle', true, true)).toBe('MoniBot: Entrando…')
  })
})
