import { type ReadableStream, TransformStream } from 'node:stream/web'
import { type llm, type stt, voice } from '@livekit/agents'
import type { AudioFrame } from '@livekit/rtc-node'
import { createLogger } from '@monibot/logger'
import {
  type AgentSource,
  buildTutorContextMessage,
  buildTutorSystemPrompt,
  RETRIEVAL_DEFAULT_MIN_SCORE,
  RETRIEVAL_DEFAULT_TOP_K,
  type TutoringSession,
} from '@monibot/types'
import type { AgentStatePublisher } from './agent-state-publisher'
import { retrieveChunks } from './api-client'
import type { MouthEnvelope } from './avatar/mouth-envelope'
import type { QuestionStream } from './question-stream'
import { isHearingStudent } from './speech-status'
import type { TurnTracker } from './turn-tracker'

const logger = createLogger('TutorAgent')
const EXCERPT_CHARS = 600

interface TutorAgentOptions {
  session: TutoringSession
  publisher: AgentStatePublisher
  tracker: TurnTracker
  questions: QuestionStream
  onSources: (sources: AgentSource[]) => void
  /** Set when the avatar video is on: records each reply's loudness to drive the mouth. */
  mouth?: MouthEnvelope
}

/**
 * MoniBot tutor. In the RAG condition it retrieves course material for each student turn and adds
 * it as a system message right before the student's message; otherwise the conversation is sent
 * unchanged. Both conditions share the same instructions.
 */
export class TutorAgent extends voice.Agent {
  private readonly options: TutorAgentOptions
  private lastMessageId: string | undefined
  /** Messages with part of a question, completed afterwards or abandoned. The SDK keeps them. */
  private readonly partialMessageIds = new Set<string>()

  constructor(options: TutorAgentOptions) {
    super({ instructions: buildTutorSystemPrompt() })
    this.options = options
  }

  /** Whether a student has asked anything yet. */
  get wasAsked(): boolean {
    return this.lastMessageId !== undefined
  }

  /**
   * The last question was only part of one. The LLM never sees it again: what completes it comes
   * in a message with the whole question, or never, when the student leaves.
   */
  onQuestionResumed(): void {
    if (this.lastMessageId) this.partialMessageIds.add(this.lastMessageId)
  }

  override async sttNode(
    audio: ReadableStream<AudioFrame> | AsyncIterable<AudioFrame>
  ): Promise<ReadableStream<stt.SpeechEvent | string> | null> {
    return this.options.questions.listen(audio)
  }

  override async ttsNode(
    text: ReadableStream<string> | AsyncIterable<string>,
    modelSettings: voice.ModelSettings
  ): Promise<ReadableStream<AudioFrame> | null> {
    const audio = await voice.Agent.default.ttsNode(this, text, modelSettings)
    const { mouth } = this.options
    if (!audio || !mouth) return audio
    mouth.beginSpeech()
    return audio.pipeThrough(
      new TransformStream<AudioFrame, AudioFrame>({
        transform(frame, controller) {
          mouth.append(frame.data, frame.sampleRate, frame.channels)
          controller.enqueue(frame)
        },
      })
    )
  }

  override async onUserTurnCompleted(
    turnCtx: llm.ChatContext,
    newMessage: llm.ChatMessage
  ): Promise<void> {
    const { session, publisher, tracker, questions, onSources } = this.options
    const question = questions.take()
    // The student spoke again meanwhile; the SDK calls back with the complete question.
    if (!question) throw new voice.StopResponse()
    const { transcript } = question
    const turnId = tracker.onUserTurnCompleted(question)
    this.stopIfClosed(turnId)
    newMessage.content = [transcript]
    this.lastMessageId = newMessage.id
    turnCtx.items = turnCtx.items.filter(({ id }) => !this.partialMessageIds.has(id))

    if (!session.ragEnabled) {
      onSources([])
      publisher.publish({ state: 'thinking', turnId, studentTranscript: transcript })
      return
    }

    publisher.publish({ state: 'searching_rag', turnId, studentTranscript: transcript })
    try {
      const retrieval = await retrieveChunks({
        query: transcript,
        topK: RETRIEVAL_DEFAULT_TOP_K,
        minScore: RETRIEVAL_DEFAULT_MIN_SCORE,
      })
      tracker.onRetrieval({
        ragLatencyMs: retrieval.ragLatencyMs,
        chunks: retrieval.chunks.map((chunk) => ({
          chunkId: chunk.chunkId,
          score: chunk.score,
          excerpt: chunk.content.slice(0, EXCERPT_CHARS),
        })),
      })
      onSources(
        retrieval.chunks.map((chunk) => ({
          documentTitle: chunk.documentTitle,
          score: chunk.score,
          excerpt: chunk.content.slice(0, EXCERPT_CHARS),
          isCode: chunk.metadata.isCode ?? false,
          category: chunk.documentCategory,
          page: chunk.metadata.page,
        }))
      )
      // turnCtx already holds the student message; a system message after it makes Llama emit a
      // literal "assistant" header, so the context goes right before it (same order as the playground).
      turnCtx.addMessage({
        role: 'system',
        content: buildTutorContextMessage(retrieval.chunks),
        createdAt: newMessage.createdAt - 1,
      })
    } catch (error) {
      this.stopIfClosed(turnId)
      // The RAG condition must never silently answer without retrieval: skip this reply.
      logger.error('Retrieval failed; turn skipped', { sessionId: session.id, error })
      tracker.onRetrievalFailed()
      questions.release()
      publisher.publish({ state: 'idle' })
      throw new voice.StopResponse()
    }
    this.stopIfClosed(turnId)
    publisher.publish({ state: 'thinking' })
  }

  /** Interrupting the session only reaches an answer that already exists, not one about to. */
  private stopIfClosed(turnId: string): void {
    const { publisher, tracker, questions } = this.options
    if (tracker.isOpen(turnId)) return
    questions.release()
    // Unless the student went on with the question, nobody is there to listen.
    if (!isHearingStudent(publisher.state)) publisher.publish({ state: 'idle' })
    throw new voice.StopResponse()
  }
}
