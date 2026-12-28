import type { AgentState } from '@monibot/types'
import { AudioLines, Brain, Ear, type LucideIcon, Mic, PauseCircle, Search } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { Badge } from '@/components/ui/badge'
import { Spinner } from '@/components/ui/spinner'
import { AGENT_STATE_LABELS } from '@/lib/labels'
import { cn } from '@/lib/utils'

export type AgentActivityKind = 'none' | 'spinner' | 'waveform'

export interface AgentStateVisual {
  label: string
  icon: LucideIcon
  activity: AgentActivityKind
  pillClassName: string
}

const AGENT_STATE_VISUALS = {
  idle: {
    icon: PauseCircle,
    activity: 'none',
    pillClassName: 'bg-agent-idle text-agent-idle-fg border-agent-idle-fg/20',
  },
  listening: {
    icon: Mic,
    activity: 'waveform',
    pillClassName: 'bg-agent-listening text-agent-listening-fg border-agent-listening-fg/25',
  },
  understanding: {
    icon: Ear,
    activity: 'spinner',
    pillClassName:
      'bg-agent-understanding text-agent-understanding-fg border-agent-understanding-fg/25',
  },
  searching_rag: {
    icon: Search,
    activity: 'waveform',
    pillClassName: 'bg-agent-searching text-agent-searching-fg border-agent-searching-fg/25',
  },
  thinking: {
    icon: Brain,
    activity: 'spinner',
    pillClassName: 'bg-agent-thinking text-agent-thinking-fg border-agent-thinking-fg/25',
  },
  speaking: {
    icon: AudioLines,
    activity: 'waveform',
    pillClassName: 'bg-agent-speaking text-agent-speaking-fg border-agent-speaking-fg/25',
  },
} as const satisfies Record<
  AgentState,
  { icon: LucideIcon; activity: AgentActivityKind; pillClassName: string }
>

const JOINING_LABEL = 'Entrando…'
const JOINING_VISUAL: AgentStateVisual = {
  label: JOINING_LABEL,
  icon: PauseCircle,
  activity: 'spinner',
  pillClassName: 'bg-agent-listening text-agent-listening-fg border-agent-listening-fg/25',
}

/** Resolves the semantic tokens, icon, and calm motion indicator for any canonical `AgentState`. */
export function getAgentStateVisual(state: AgentState, joining = false): AgentStateVisual {
  if (joining) return JOINING_VISUAL
  const config = AGENT_STATE_VISUALS[state]
  return {
    label: AGENT_STATE_LABELS[state],
    icon: config.icon,
    activity: config.activity,
    pillClassName: config.pillClassName,
  }
}

/** Formats the visible pt-BR label for `AgentStatePill`, optionally prefixed with `MoniBot: `. */
export function formatAgentStateText(
  state: AgentState,
  showPrefix = false,
  joining = false
): string {
  const label = joining ? JOINING_LABEL : AGENT_STATE_LABELS[state]
  return showPrefix ? `MoniBot: ${label}` : label
}

export interface AgentStatePillProps {
  state: AgentState
  joining?: boolean
  size?: 'sm' | 'md'
  showPrefix?: boolean
  className?: string
}

/**
 * Tells the states apart by how the bars move: together while listening, one after the other while
 * searching, in height while speaking. The cue comes from the state, never from a measured volume.
 */
function CalmWaveform({ state, size }: { state: AgentState; size: 'sm' | 'md' }) {
  return (
    <svg
      width={size === 'sm' ? 14 : 16}
      height={size === 'sm' ? 12 : 14}
      viewBox="0 0 16 14"
      fill="none"
      aria-hidden="true"
      data-cue={state}
      className="agent-waveform shrink-0 max-sm:hidden"
    >
      <rect x="1" y="4" width="2" height="6" rx="1" fill="currentColor" className="agent-bar" />
      <rect x="5" y="2" width="2" height="10" rx="1" fill="currentColor" className="agent-bar" />
      <rect x="9" y="3" width="2" height="8" rx="1" fill="currentColor" className="agent-bar" />
      <rect x="13" y="5" width="2" height="4" rx="1" fill="currentColor" className="agent-bar" />
    </svg>
  )
}

/**
 * Calm voice-agent status pill covering all 6 canonical `AgentState` values with polite live-region
 * semantics and reduced-motion compliance. Phones show only the icon and the state, without the
 * prefix and cut if it does not fit; screen readers always get the whole text.
 */
export function AgentStatePill({
  state,
  joining = false,
  size = 'md',
  showPrefix = false,
  className,
}: AgentStatePillProps) {
  const visual = getAgentStateVisual(state, joining)
  const Icon = visual.icon
  const surface = useRef<HTMLSpanElement>(null)
  const content = useRef<HTMLSpanElement>(null)
  const settled = useRef<{ label: string; width: number } | null>(null)

  // The label changes at once; the surface behind it travels from the width it had on screen.
  useLayoutEffect(() => {
    const back = surface.current
    const front = content.current
    const pill = back?.parentElement
    if (!back || !front || !pill) return
    const width = pill.getBoundingClientRect().width
    const previous = settled.current
    settled.current = { label: visual.label, width }
    if (!previous || previous.label === visual.label) return

    // Still travelling, the surface is short of its pill by as much as it was before the change.
    const shortBy = width - back.getBoundingClientRect().width
    for (const element of [back, front])
      for (const animation of element.getAnimations()) animation.cancel()
    if (!window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return

    const inset = (width - (previous.width - shortBy)) / 2
    const timing = { duration: 180, easing: 'cubic-bezier(.22,1,.36,1)' }
    if (Math.abs(inset) >= 0.5) {
      // At rest it reaches over the pill's own transparent border.
      const from = `${inset - 1}px`
      back.animate({ left: [from, '-1px'], right: [from, '-1px'] }, timing)
    }
    // Inset as far as the surface, the label keeps the pill's padding while it is uncovered.
    const covered = Math.max(0, inset)
    front.animate(
      { opacity: [0.4, 1], clipPath: [`inset(0 ${covered}px)`, 'inset(0 0px)'] },
      timing
    )
  }, [visual.label])

  return (
    <Badge
      variant="outline"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-agent-state={joining ? 'joining' : state}
      className={cn(
        'relative isolate rounded-full font-medium',
        size === 'sm' ? 'gap-1.5 px-2.5 py-1 text-xs' : 'gap-2 px-3.5 py-1.5 text-[12.5px]',
        visual.pillClassName,
        'border-transparent bg-transparent',
        className
      )}
    >
      <span
        ref={surface}
        aria-hidden="true"
        className={cn(
          'agent-surface absolute -inset-px -z-10 rounded-full border',
          visual.pillClassName
        )}
      />
      <span ref={content} className="inline-flex min-w-0 items-center gap-[inherit]">
        {!joining && (
          <Icon
            className={cn('shrink-0', size === 'sm' ? 'size-3' : 'size-3.5')}
            aria-hidden="true"
          />
        )}
        <span className="max-sm:sr-only">{formatAgentStateText(state, showPrefix, joining)}</span>
        <span aria-hidden="true" className="truncate sm:hidden">
          {visual.label}
        </span>
        {visual.activity === 'waveform' && <CalmWaveform state={state} size={size} />}
        {visual.activity === 'spinner' && (
          <Spinner
            aria-hidden="true"
            className={cn(
              'shrink-0 motion-reduce:animate-none',
              !joining && 'max-sm:hidden',
              size === 'sm' ? 'size-3' : 'size-3.5'
            )}
          />
        )}
      </span>
    </Badge>
  )
}
