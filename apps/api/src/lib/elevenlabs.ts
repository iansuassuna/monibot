import type { PinnedConnect } from '@monibot/outbound'
import {
  type ElevenLabsFailure,
  elevenLabsAudioMessage,
  elevenLabsSttUrl,
  readElevenLabsMessage,
} from '@monibot/types'

/** The service answered that it will not do it. */
export class ElevenLabsRefusal extends Error {
  constructor(readonly failure: ElevenLabsFailure | 'closed') {
    super(`ElevenLabs refused: ${failure}`)
    this.name = 'ElevenLabsRefusal'
  }
}

const SAMPLE_RATE = 16_000

/**
 * Opens a live transcription as the worker does, and closes it. Without silence to transcribe it
 * settles once the service accepted the credential, which is before any audio, and costs nothing.
 */
export async function tryLiveTranscription({
  endpoint,
  credential,
  connect,
  model,
  language,
  silenceSeconds = 0,
  signal,
}: {
  endpoint: string
  credential: string | undefined
  connect: PinnedConnect
  model: string
  language: string
  silenceSeconds?: number
  signal: AbortSignal
}): Promise<void> {
  const ending = new AbortController()
  const silence = Buffer.alloc(silenceSeconds * SAMPLE_RATE * 2).toString('base64')
  const url = elevenLabsSttUrl(endpoint, { model, language, sampleRate: SAMPLE_RATE })
  try {
    await new Promise<void>((resolve, reject) => {
      const refuse = (failure: ElevenLabsRefusal['failure']) =>
        reject(new ElevenLabsRefusal(failure))
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      const socket = connect(url, {
        headers: credential ? { 'xi-api-key': credential } : {},
        signal: AbortSignal.any([signal, ending.signal]),
        onMessage: (data) => {
          const message = readElevenLabsMessage(data)
          if (message?.type === 'failed') refuse(message.failure)
          if (message?.type === 'final') resolve()
          if (message?.type !== 'started') return
          if (silenceSeconds === 0) return resolve()
          const audio = elevenLabsAudioMessage(silence, { sampleRate: SAMPLE_RATE, commit: true })
          socket.then(({ send }) => send(audio)).catch(reject)
        },
        onClose: () => refuse('closed'),
      })
      socket.catch(reject)
    })
  } finally {
    ending.abort()
  }
}
