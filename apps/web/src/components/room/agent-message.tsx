'use client'

import { useLayoutEffect, useRef, useState } from 'react'

interface AgentMessageProps {
  text: string
  /** Who spoke and when, below the bubble. */
  caption: string
  /** The surface sets off, with this timing, to a bubble taller than it. */
  onGrow: (timing: KeyframeAnimationOptions) => void
}

/** The words of a text, each with the space before it, so that they wrap as plain text does. */
function wordsOf(text: string): string[] {
  return text.match(/\s*\S+/g) ?? []
}

/**
 * A message of MoniBot, which grows while he says it. Each word shows up in its final place, and
 * the surface behind the text travels to its new size: nothing that was already read moves.
 */
export function AgentMessage({ text, caption, onGrow }: AgentMessageProps) {
  const words = wordsOf(text)
  const [firstWords] = useState(words.length)
  const bubble = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLSpanElement>(null)
  const content = useRef<HTMLSpanElement>(null)
  const below = useRef<HTMLSpanElement>(null)
  const settled = useRef<{ text: string; width: number; height: number } | null>(null)

  useLayoutEffect(() => {
    const [box, back, front, label] = [
      bubble.current,
      surface.current,
      content.current,
      below.current,
    ]
    if (!box || !back || !front || !label) return
    const { width, height } = box.getBoundingClientRect()
    const shown = back.getBoundingClientRect()
    const previous = settled.current
    settled.current = { text, width, height }
    if (!previous || previous.text === text) return

    // Still travelling, the surface is short of its bubble by as much as it was before the change.
    const right = width - previous.width + (width - shown.width)
    const bottom = height - previous.height + (height - shown.height)
    const timing = { duration: 180, easing: 'cubic-bezier(.22,1,.36,1)' }
    // Also for a word on the same line: the two movements cancel out only if they restart together.
    if (bottom >= 0.5) onGrow(timing)
    for (const element of [back, front, label])
      for (const animation of element.getAnimations()) animation.cancel()
    if (!window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return
    if (Math.abs(right) < 0.5 && Math.abs(bottom) < 0.5) return

    // At rest it reaches over the bubble's own transparent border.
    back.animate({ right: [`${right - 1}px`, '-1px'], bottom: [`${bottom - 1}px`, '-1px'] }, timing)
    front.animate(
      {
        clipPath: [
          `inset(0 ${Math.max(0, right)}px ${Math.max(0, bottom)}px 0)`,
          'inset(0 0px 0px 0)',
        ],
      },
      timing
    )
    label.animate({ translate: [`0 ${-bottom}px`, '0 0px'] }, timing)
  }, [text, onGrow])

  return (
    <>
      <div
        ref={bubble}
        className="relative isolate max-w-[92%] break-words rounded-2xl rounded-bl-sm border border-transparent px-3.5 py-2.5 text-[13px] text-foreground leading-[1.6]"
      >
        <span
          ref={surface}
          aria-hidden="true"
          className="-inset-px -z-10 absolute rounded-2xl rounded-bl-sm border border-border bg-muted"
        />
        <span ref={content} className="block">
          {words.map((word, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a word never changes place
            <span key={index} className={index < firstWords ? undefined : 'word-arrival'}>
              {word}
            </span>
          ))}
        </span>
      </div>
      <span ref={below} className="pl-1 font-mono text-[11px] text-muted-foreground tabular-nums">
        {caption}
      </span>
    </>
  )
}
