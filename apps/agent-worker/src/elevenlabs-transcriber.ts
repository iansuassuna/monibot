import type { PinnedConnect, PinnedSocket } from '@monibot/outbound'
import { elevenLabsAudioMessage, elevenLabsSttUrl, readElevenLabsMessage } from '@monibot/types'
import type { LiveTranscriber, LiveTranscription } from './live-transcriber'

/** The service takes few large messages better than many small ones. */
const CHUNK_SECONDS = 0.1
/** By itself the service cuts the text after about 36 s, and we could not tell its cut from ours. */
const COMMIT_SECONDS = 25

export interface ElevenLabsSettings {
  endpoint: string
  apiKey: string
  model: string
  language: string
  connect: PinnedConnect
}

/** Its message names a code of ours, never what the service said. */
export class LiveTranscriptionError extends Error {
  constructor(readonly code: string) {
    super(`Live transcription failed: ${code}`)
    this.name = 'LiveTranscriptionError'
  }
}

const joined = (texts: string[]) =>
  texts
    .map((text) => text.trim())
    .filter(Boolean)
    .join(' ')

/** One connection per stretch of speech, opened when it starts: the voice detection cuts it. */
export function createElevenLabsTranscriber(settings: ElevenLabsSettings): LiveTranscriber {
  return {
    start: ({ onPartial, signal }) => {
      const result = Promise.withResolvers<string>()
      // Whoever asks for the text gets the failure; it may come before anyone does.
      result.promise.catch(() => undefined)
      const ending = new AbortController()
      const finals: string[] = []
      /** Messages from before the connection was open. */
      const waiting: string[] = []
      let socket: PinnedSocket | undefined
      let sampleRate: number | undefined
      let chunk: Buffer[] = []
      let chunkBytes = 0
      let uncommittedBytes = 0
      let commits = 0
      let isFinished = false
      let isOver = false

      const end = (settle: () => void) => {
        if (isOver) return
        isOver = true
        settle()
        signal.removeEventListener('abort', giveUp)
        ending.abort()
      }
      const fail = (error: unknown) => end(() => result.reject(error))
      const giveUp = () => fail(signal.reason)
      if (signal.aborted) giveUp()
      else signal.addEventListener('abort', giveUp, { once: true })

      const onMessage = (data: string) => {
        if (isOver) return
        const message = readElevenLabsMessage(data)
        if (message?.type === 'failed') return fail(new LiveTranscriptionError(message.failure))
        if (message?.type === 'partial') return onPartial(joined([...finals, message.text]))
        if (message?.type !== 'final') return
        finals.push(message.text)
        if (isFinished && finals.length >= commits) end(() => result.resolve(joined(finals)))
        else onPartial(joined(finals))
      }

      const connect = async (rate: number) => {
        const url = elevenLabsSttUrl(settings.endpoint, { ...settings, sampleRate: rate })
        const opened = await settings.connect(url, {
          headers: { 'xi-api-key': settings.apiKey },
          signal: ending.signal,
          onMessage,
          onClose: () => fail(new LiveTranscriptionError('closed')),
        })
        for (const message of waiting.splice(0)) opened.send(message)
        socket = opened
      }

      const flush = (rate: number, commit: boolean) => {
        const audio = Buffer.concat(chunk).toString('base64')
        chunk = []
        chunkBytes = 0
        if (commit) {
          commits++
          uncommittedBytes = 0
        }
        const message = elevenLabsAudioMessage(audio, { sampleRate: rate, commit })
        if (socket) socket.send(message)
        else waiting.push(message)
      }

      const push: LiveTranscription['push'] = (frame) => {
        if (isOver || isFinished) return
        const { data } = frame
        if (sampleRate === undefined) {
          sampleRate = frame.sampleRate
          connect(sampleRate).catch(fail)
        }
        const bytesPerSecond = sampleRate * 2
        // A copy: the voice detection goes on writing in the same memory.
        chunk.push(Buffer.from(data.slice().buffer))
        chunkBytes += data.byteLength
        uncommittedBytes += data.byteLength
        if (chunkBytes >= CHUNK_SECONDS * bytesPerSecond) {
          flush(sampleRate, uncommittedBytes >= COMMIT_SECONDS * bytesPerSecond)
        }
      }

      return {
        push,
        finish: () => {
          if (!isOver && !isFinished) {
            isFinished = true
            if (sampleRate === undefined) end(() => result.resolve(''))
            else flush(sampleRate, true)
          }
          return result.promise
        },
      }
    },
  }
}
