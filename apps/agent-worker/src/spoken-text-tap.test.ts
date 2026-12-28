import { afterEach, describe, expect, test } from 'bun:test'
import { ReadableStream } from 'node:stream/web'
import { initializeLogger, llm, voice } from '@livekit/agents'
import { AudioFrame, Room } from '@livekit/rtc-node'
import { SpeechPace } from './speech-pace'
import { tapSpokenText } from './spoken-text-tap'

initializeLogger({ pretty: false, level: 'silent' })

const SAMPLE_RATE = 24_000
const SENTENCE = 'O que você acha que acontece se a condição nunca ficar falsa?'
/** What Piper takes to say it. */
const SENTENCE_MS = 3_300

/** Takes as long as a loudspeaker to play, in silence. */
class SilentOutput extends voice.AudioOutput {
  private playedMs = 0
  private startedAt = 0
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor() {
    super(SAMPLE_RATE, undefined, { pause: true })
  }

  override async captureFrame(frame: AudioFrame): Promise<void> {
    await super.captureFrame(frame)
    if (this.playedMs === 0) {
      this.startedAt = Date.now()
      this.onPlaybackStarted(this.startedAt)
    }
    this.playedMs += (frame.samplesPerChannel / frame.sampleRate) * 1_000
  }

  override flush(): void {
    super.flush()
    if (this.playedMs > 0) this.timer = setTimeout(() => this.finish(false), this.playedMs)
  }

  override clearBuffer(): void {
    if (this.playedMs > 0) this.finish(true)
  }

  private finish(interrupted: boolean): void {
    clearTimeout(this.timer)
    this.playedMs = 0
    this.onPlaybackFinished({
      playbackPosition: (Date.now() - this.startedAt) / 1_000,
      interrupted,
    })
  }
}

function streamOf<T>(...items: T[]): ReadableStream<T> {
  return new ReadableStream<T>({
    start(controller) {
      for (const item of items) controller.enqueue(item)
      controller.close()
    },
  })
}

/** Answers with the sentence, without a language or a voice model. */
class SentenceAgent extends voice.Agent {
  override async llmNode() {
    return streamOf(SENTENCE.slice(0, 20), SENTENCE.slice(20))
  }

  override async ttsNode() {
    const samples = (SENTENCE_MS / 1_000) * SAMPLE_RATE
    return streamOf(new AudioFrame(new Int16Array(samples), SAMPLE_RATE, 1, samples))
  }
}

class UnusedLlm extends llm.LLM {
  label(): string {
    return 'unused'
  }
  chat(): llm.LLMStream {
    throw new Error('The agent answers by itself')
  }
}

let session: voice.AgentSession | undefined
afterEach(() => session?.close())

/** MoniBot answers through the SDK's own session, in a room that is not connected. */
async function answer() {
  const agentSession = new voice.AgentSession({ llm: new UnusedLlm() })
  session = agentSession
  agentSession.output.audio = new SilentOutput()
  await agentSession.start({
    agent: new SentenceAgent({ instructions: '' }),
    room: new Room(),
    inputOptions: { audioEnabled: false, textEnabled: false },
    outputOptions: { audioEnabled: false },
    record: false,
  })
  const heard: string[] = []
  const pace = new SpeechPace()
  pace.onSentence({
    speechId: 'greeting',
    charactersCount: SENTENCE.length,
    audioDurationMs: SENTENCE_MS,
  })
  const tapped = tapSpokenText(agentSession._roomIO, pace, {
    onWords: (words) => heard.push(words),
    onEnd: () => {},
  })
  const recorded: (string | undefined)[] = []
  agentSession.on(voice.AgentSessionEventTypes.ConversationItemAdded, ({ item }) => {
    if (item.type === 'message' && item.role === 'assistant') recorded.push(item.textContent)
  })
  const speech = agentSession.generateReply({ userInput: '?' })
  return { speech, tapped, recorded, text: () => heard.join('') }
}

describe('tapSpokenText', () => {
  test('hears the words at the pace of the voice, and all of them', async () => {
    const { speech, tapped, text } = await answer()
    expect(tapped).toBe(true)
    await Bun.sleep(SENTENCE_MS / 2)
    const half = text().length / SENTENCE.length
    expect(half).toBeGreaterThan(0.35)
    expect(half).toBeLessThan(0.65)
    await speech.waitForPlayout()
    expect(text()).toBe(SENTENCE)
  })

  test('an interrupted answer is recorded as heard, at most one word behind the page', async () => {
    const { speech, recorded, text } = await answer()
    await Bun.sleep(SENTENCE_MS / 2)
    speech.interrupt()
    await speech.waitForPlayout()
    await Bun.sleep(50)
    expect(text().length).toBeLessThan(SENTENCE.length * 0.75)
    expect(recorded).toHaveLength(1)
    // The SDK counts a word as heard halfway through it, and the page gets it at its start.
    const shown = text().trim().split(' ')
    const kept = recorded[0]?.trim().split(' ') ?? []
    expect(shown.slice(0, kept.length)).toEqual(kept)
    expect(shown.length - kept.length).toBeLessThanOrEqual(1)
  })

  test('says so when the SDK is not the expected one', () => {
    expect(tapSpokenText(undefined, new SpeechPace(), { onWords: () => {}, onEnd: () => {} })).toBe(
      false
    )
  })
})
