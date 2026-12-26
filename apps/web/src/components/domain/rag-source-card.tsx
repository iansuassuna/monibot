'use client'

import { SIMILARITY_HIGH_MIN_SCORE, SIMILARITY_MODERATE_MIN_SCORE } from '@monibot/types'
import { Check, Copy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type SimilarityTierName = 'high' | 'moderate' | 'low'

export interface SimilarityTierInfo {
  tier: SimilarityTierName
  symbol: '●' | '◐' | '▲'
  label: 'Alta' | 'Média' | 'Baixa'
  badgeClassName: string
}

/**
 * Classifies a cosine similarity score into MoniBot's three semantic RAG relevance tiers:
 * - from `SIMILARITY_HIGH_MIN_SCORE` -> `● Alta` (`--sim-high-*`)
 * - from `SIMILARITY_MODERATE_MIN_SCORE` -> `◐ Média` (`--sim-moderate-*`)
 * - below it (or non-finite) -> `▲ Baixa` (`--sim-low-*`)
 */
export function getSimilarityTier(score: number): SimilarityTierInfo {
  if (!Number.isFinite(score) || score < SIMILARITY_MODERATE_MIN_SCORE) {
    return {
      tier: 'low',
      symbol: '▲',
      label: 'Baixa',
      badgeClassName: 'bg-sim-low-bg text-sim-low-fg border-sim-low-fg/25',
    }
  }
  if (score >= SIMILARITY_HIGH_MIN_SCORE) {
    return {
      tier: 'high',
      symbol: '●',
      label: 'Alta',
      badgeClassName: 'bg-sim-high-bg text-sim-high-fg border-sim-high-fg/25',
    }
  }
  return {
    tier: 'moderate',
    symbol: '◐',
    label: 'Média',
    badgeClassName: 'bg-sim-moderate-bg text-sim-moderate-fg border-sim-moderate-fg/25',
  }
}

/** Formats a cosine similarity score with fixed `2` or `3` decimals for `tabular-nums` badges. */
export function formatSimilarityScore(score: number, precision: 2 | 3 = 2): string {
  const safeScore = Number.isFinite(score) ? score : 0
  return safeScore.toFixed(precision)
}

export interface RagSourceCardProps {
  index?: number
  documentTitle: string
  /** Second line, below the title: where in the material the excerpt is, or its type. */
  detail?: string
  score: number
  excerpt: string
  isCode?: boolean
  density?: 'compact' | 'detailed'
  scorePrecision?: 2 | 3
  copyable?: boolean
  className?: string
}

/**
 * Domain composite displaying a retrieved course-material chunk with its `[n]` index chip,
 * full readable document title, cosine similarity tier badge, wrapped Geist Mono excerpt well,
 * and optional clipboard copy control.
 */
export function RagSourceCard({
  index,
  documentTitle,
  detail,
  score,
  excerpt,
  isCode = false,
  density = 'compact',
  scorePrecision,
  copyable = true,
  className,
}: RagSourceCardProps) {
  const [copied, setCopied] = useState(false)
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        clearTimeout(resetTimerRef.current)
      }
    }
  }, [])

  const precision = scorePrecision ?? (density === 'detailed' ? 3 : 2)
  const tier = getSimilarityTier(score)
  const formattedScore = formatSimilarityScore(score, precision)
  const isHighlighted = index === 1 && density === 'compact'

  async function handleCopy() {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return
    try {
      await navigator.clipboard.writeText(excerpt)
      setCopied(true)
      if (resetTimerRef.current !== null) {
        clearTimeout(resetTimerRef.current)
      }
      resetTimerRef.current = setTimeout(() => {
        setCopied(false)
      }, 1800)
    } catch {
      // Clipboard write may fail when document focus is lost; ignore silently without console noise.
    }
  }

  return (
    <article
      data-slot="rag-source-card"
      data-density={density}
      data-not-typeset
      className={cn(
        'not-typeset flex flex-col rounded-xl border bg-muted/35 transition-colors',
        isHighlighted ? 'border-primary/35 bg-accent/25' : 'border-border',
        density === 'compact' ? 'gap-2.5 p-3' : 'gap-3 p-4',
        className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          {index !== undefined && (
            <Badge
              variant="outline"
              className={cn(
                'rounded-sm px-1.5 py-0.5 font-mono text-[11px] tabular-nums',
                isHighlighted
                  ? 'border-primary/30 bg-accent text-accent-foreground'
                  : 'border-border bg-muted text-muted-foreground'
              )}
            >
              [{index}]
            </Badge>
          )}
          <div className="min-w-0">
            <h3
              className={cn(
                'break-words font-semibold text-foreground',
                density === 'compact' ? 'text-[12.5px] leading-[17px]' : 'text-sm leading-snug'
              )}
            >
              {documentTitle}
            </h3>
            {detail && (
              <p className="mt-0.5 break-words text-[11.5px] text-muted-foreground">{detail}</p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Badge
            variant="outline"
            className={cn(
              'gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums',
              tier.badgeClassName
            )}
          >
            <span aria-hidden="true">{tier.symbol}</span>
            <span>
              {formattedScore} {tier.label}
            </span>
          </Badge>

          {copyable && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleCopy}
              aria-label={
                copied
                  ? 'Copiado'
                  : index !== undefined
                    ? `Copiar trecho ${index}`
                    : `Copiar trecho de ${documentTitle}`
              }
              title={copied ? 'Copiado' : 'Copiar trecho'}
              className="size-6 rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {copied ? (
                <Check className="size-3.5 text-success-ink" aria-hidden="true" />
              ) : (
                <Copy className="size-3.5" aria-hidden="true" />
              )}
              <span className="sr-only">{copied ? 'Copiado' : 'Copiar trecho'}</span>
            </Button>
          )}
        </div>
      </div>

      {isCode ? (
        <pre className="whitespace-pre-wrap break-words rounded-lg border border-border bg-background p-2.5 font-mono text-[11.5px] leading-[17px] text-foreground">
          <code>{excerpt}</code>
        </pre>
      ) : (
        <div
          className={cn(
            'whitespace-pre-wrap break-words rounded-lg border border-border bg-background/80 px-2.5 py-2 text-foreground/90',
            density === 'compact'
              ? 'font-mono text-[11.5px] leading-[17px]'
              : 'text-[13px] leading-relaxed'
          )}
        >
          {excerpt}
        </div>
      )}
    </article>
  )
}
