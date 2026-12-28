import { randomUUID } from 'node:crypto'
import type { AgentSpeechEvent } from '@monibot/types'

/** What MoniBot has said so far of one speech. */
export type SpokenText = Pick<AgentSpeechEvent, 'speechId' | 'text'>

interface LiveSpeechOptions {
  /** Whether the voice session never reports the speech that starts now, as a repeat request. */
  isUnreported: () => boolean
  onWords: (spoken: SpokenText) => void
  /** An unreported speech ended, with the words that were heard. */
  onUnreportedEnd: (spoken: SpokenText) => void
}

/** Gathers the words of each speech as they are heard, under an id that its final text shares. */
export class LiveSpeech {
  private current: (SpokenText & { isUnreported: boolean }) | undefined
  /** Words are still coming for the speech that began last. */
  private isOpen = false

  constructor(private readonly options: LiveSpeechOptions) {}

  onWords(words: string): void {
    if (!this.isOpen) {
      this.isOpen = true
      this.current = {
        speechId: randomUUID(),
        text: '',
        isUnreported: this.options.isUnreported(),
      }
    }
    // Reported before its last words came: the final text already has them.
    if (!this.current) return
    this.current.text += words
    const { speechId, text } = this.current
    if (text.trim()) this.options.onWords({ speechId, text })
  }

  /** The synchronizer has no more words for this speech. */
  onEnd(): void {
    this.isOpen = false
    if (!this.current?.isUnreported) return
    const { speechId, text } = this.current
    this.current = undefined
    if (text.trim()) this.options.onUnreportedEnd({ speechId, text })
  }

  /** Closes the speech and returns what was heard of it, or `undefined` when nothing was. */
  finish(): SpokenText | undefined {
    const heard = this.current
    this.current = undefined
    return heard && { speechId: heard.speechId, text: heard.text }
  }
}
