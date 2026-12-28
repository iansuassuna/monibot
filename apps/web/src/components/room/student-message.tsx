'use client'

import { useState } from 'react'
import { spokenWordsOf } from '@/lib/spoken-words'
import { cn } from '@/lib/utils'
import type { TranscriptEntry } from '@/stores/agent-state-store'
import { CalmThreeDots } from './calm-three-dots'

interface StudentMessageProps {
  entry: TranscriptEntry
  /** When it was said, for one that is over. */
  time: string
}

/**
 * What the student says. While it is being transcribed the bubble is light, and the words that may
 * still change are dimmer than the ones that will not; it fills in with the final question.
 */
export function StudentMessage({ entry, time }: StudentMessageProps) {
  const { text, live, confirmedLength, awaitingWords } = entry
  const words = spokenWordsOf(text, confirmedLength)
  const [firstWords] = useState(words.length)

  return (
    <>
      <div
        className={cn(
          'student-bubble max-w-[88%] break-words rounded-2xl rounded-br-sm px-3.5 py-2.5 text-[13px] leading-[1.6] ring-1 ring-inset',
          live ? 'bg-accent ring-primary/40' : 'bg-primary ring-transparent'
        )}
      >
        {words.map(({ word, confirmed }, index) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: a corrected word keeps its place
            key={index}
            className={cn(
              'student-word',
              index >= firstWords && 'word-arrival',
              !live
                ? 'text-primary-foreground'
                : confirmed
                  ? 'text-accent-foreground'
                  : 'text-muted-foreground'
            )}
          >
            {word}
          </span>
        ))}
        {awaitingWords && (
          <span
            className={cn(
              'inline-flex h-[1.6em] items-center align-bottom text-muted-foreground',
              text && 'ml-1.5'
            )}
          >
            <CalmThreeDots />
          </span>
        )}
      </div>
      <span className="pr-1 font-mono text-[11px] text-muted-foreground tabular-nums">
        Você · {live ? 'falando…' : time}
      </span>
    </>
  )
}
