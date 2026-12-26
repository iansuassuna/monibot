export interface WatchedFrame {
  samples: Int16Array
  atMs: number
  /** The publisher muted the track: silence is then expected. */
  muted: boolean
  /** False while the publisher's own media key has not arrived: silence then has another cause. */
  hasKey: boolean
}

export type DecryptionVerdict = 'suspected' | 'key_missing' | 'recovered'

/**
 * Detects a likely E2EE key mismatch on a remote audio track. LiveKit reports no error when
 * frames fail to decrypt; the decoder just yields digital silence (all-zero samples), whereas a
 * live microphone always carries some noise. A sustained all-zero run on an unmuted track is
 * therefore the only observable symptom. A key that has not arrived gives the same silence and a
 * verdict of its own; once it does, the silence is counted again from there.
 */
export class DecryptionWatchdog {
  private readonly windowMs: number
  private silentSinceMs: number | null = null
  private reported: DecryptionVerdict | null = null
  private hadKey = true

  constructor({ windowMs }: { windowMs: number }) {
    this.windowMs = windowMs
  }

  /** Returns a verdict only when the state changes; null otherwise. */
  observe({ samples, atMs, muted, hasKey }: WatchedFrame): DecryptionVerdict | null {
    if (hasKey !== this.hadKey) {
      this.hadKey = hasKey
      this.silentSinceMs = null
    }
    if (muted) {
      this.silentSinceMs = null
      return null
    }
    if (samples.some((sample) => sample !== 0)) {
      this.silentSinceMs = null
      if (this.reported === null) return null
      this.reported = null
      return 'recovered'
    }
    this.silentSinceMs ??= atMs
    const verdict = hasKey ? 'suspected' : 'key_missing'
    if (this.reported === verdict || atMs - this.silentSinceMs < this.windowMs) return null
    this.reported = verdict
    return verdict
  }
}
