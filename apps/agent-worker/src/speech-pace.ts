/** Units of the SDK's synchronizer in one second: each is 10 ms of voice. */
export const PACE_UNITS_PER_SECOND = 100
/** Of `piper-pt_BR-faber-medium` as the call plays it (2026-12-28); only until the first sentence. */
const INITIAL_CHARACTERS_PER_SECOND = 20
/** A shorter speech says little about the voice, as most of it is the pause at the end. */
const MIN_MEASURED_MS = 2_000

interface SentenceMetrics {
  speechId?: string
  charactersCount: number
  audioDurationMs: number
}

/**
 * How fast MoniBot is talking, from the length of the audio of his own sentences. They are
 * synthesized well ahead of the voice, so it soon fits the speech being played.
 */
export class SpeechPace {
  private charactersPerSecond = INITIAL_CHARACTERS_PER_SECOND
  private speech = { id: undefined as string | undefined, characters: 0, durationMs: 0 }

  onSentence({ speechId, charactersCount, audioDurationMs }: SentenceMetrics): void {
    if (this.speech.id !== speechId || speechId === undefined)
      this.speech = { id: speechId, characters: 0, durationMs: 0 }
    this.speech.characters += charactersCount
    this.speech.durationMs += audioDurationMs
    const { characters, durationMs } = this.speech
    if (durationMs < MIN_MEASURED_MS || characters === 0) return
    this.charactersPerSecond = characters / (durationMs / 1_000)
  }

  /** How long the voice takes to say the text, in units. */
  unitsOf(text: string): number {
    return Math.round((text.length / this.charactersPerSecond) * PACE_UNITS_PER_SECOND)
  }
}
