import { stt } from '@livekit/agents'
import type { AudioFrame } from '@livekit/rtc-node'

/** One stretch of speech, transcribed while it is spoken. */
export interface LiveTranscription {
  /** In order, from the start of the speech, with nothing missing in between. */
  push: (frame: AudioFrame) => void
  /** The speech ended. Its whole text, empty when there were no words; rejects when it was lost. */
  finish: () => Promise<string>
}

export interface LiveTranscriber {
  start: (options: {
    /** Everything heard so far of this speech. Each call replaces the ones before. */
    onPartial: (text: string) => void
    /** Gives the speech up. */
    signal: AbortSignal
  }) => LiveTranscription
}

/**
 * Stands for the transcription in the voice session, which asks nothing of the agent's
 * speech-to-text node (`QuestionStream`) without a model. It never transcribes.
 */
export class LiveSttPlaceholder extends stt.STT {
  label = 'monibot.LiveSttPlaceholder'

  constructor() {
    super({ streaming: true, interimResults: false })
  }

  protected override async _recognize(): Promise<stt.SpeechEvent> {
    throw new Error('Live speech is transcribed by QuestionStream')
  }

  override stream(): stt.SpeechStream {
    throw new Error('Live speech is transcribed by QuestionStream')
  }
}
