import { voice } from '@livekit/agents'
import { PACE_UNITS_PER_SECOND, type SpeechPace } from './speech-pace'

/** The SDK multiplies `speed` by this many units per second (`STANDARD_SPEECH_RATE`). */
const SDK_UNITS_PER_SECOND = 3.83

interface SpokenTextListener {
  onWords: (words: string) => void
  onEnd: () => void
}

/** Extends the one text output that the SDK exports. */
class SpokenTextOutput extends voice.ParalellTextOutput {
  constructor(private readonly listener: SpokenTextListener) {
    super([])
  }

  override async captureText(text: string | voice.TimedString): Promise<void> {
    this.listener.onWords(voice.isTimedString(text) ? text.text : text)
  }

  override flush(): void {
    this.listener.onEnd()
  }
}

/** Reads what the SDK declares private; the test tells when an upgrade moves it. */
function inner(target: unknown, key: string): unknown {
  return typeof target === 'object' && target !== null ? Reflect.get(target, key) : undefined
}

/**
 * Hears MoniBot's words as the voice reaches them, and sets their pace. Call it after the session
 * starts and before anything is said. Returns `false` when the SDK is not as expected.
 *
 * The SDK takes one transcription output. Giving it ours would remove the synchronizer that also
 * tells how much of an interrupted answer was heard, so ours joins the outputs that follow it.
 *
 * By itself the SDK counts English syllables at a fixed rate, about a third slower than Piper in
 * Portuguese (measured on 2026-12-28): the text fell behind the voice, and an interrupted answer
 * was recorded shorter than what was heard.
 */
export function tapSpokenText(
  roomIO: voice.RoomIO | undefined,
  pace: SpeechPace,
  listener: SpokenTextListener
): boolean {
  const synchronizer = inner(roomIO, 'transcriptionSynchronizer')
  const options = inner(synchronizer, 'options')
  const rotateSegment = inner(synchronizer, 'rotateSegment')
  const outputs = inner(roomIO, 'agentTranscriptOutput')
  if (
    typeof options !== 'object' ||
    options === null ||
    typeof rotateSegment !== 'function' ||
    !(outputs instanceof voice.ParalellTextOutput)
  )
    return false
  outputs._sinks.push(new SpokenTextOutput(listener))
  Object.assign(options, {
    speed: PACE_UNITS_PER_SECOND / SDK_UNITS_PER_SECOND,
    splitWords: (text: string) => [[text, 0, text.length]],
    hyphenateWord: (text: string) => new Array<string>(pace.unitsOf(text)).fill(''),
  })
  // The first segment was already made, with the SDK's pace.
  rotateSegment.call(synchronizer)
  return true
}
