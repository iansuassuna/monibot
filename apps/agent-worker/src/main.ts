import { fileURLToPath } from 'node:url'
import {
  cli,
  defineAgent,
  type JobContext,
  type JobProcess,
  type JobRequest,
  ServerOptions,
  type VAD,
  voice,
} from '@livekit/agents'
import * as openai from '@livekit/agents-plugin-openai'
import * as silero from '@livekit/agents-plugin-silero'
import { createLogger } from '@monibot/logger'
import {
  AGENT_DISPLAY_NAME,
  type AgentDispatchMetadata,
  type AgentSource,
  agentDispatchMetadataSchema,
  type WorkerInferenceConfig,
} from '@monibot/types'
import { AgentStatePublisher } from './agent-state-publisher'
import { AnswerPause } from './answer-pause'
import {
  fetchE2eeKey,
  fetchSession,
  sendAgentEvent,
  sendDiscardedTurn,
  sendInferenceConfig,
  sendInteractionLog,
} from './api-client'
import { publishAvatarVideo } from './avatar/avatar-video'
import { MouthEnvelope } from './avatar/mouth-envelope'
import { encryptRoomData, sharedKeyE2eeOptions, watchStudentAudioDecryption } from './e2ee'
import { newCallIdentity, openEncryptedCall } from './encrypted-call'
import { env, hostedLlm } from './env'
import { describeInference, PREEMPTIVE_GENERATION } from './inference-config'
import { startMatrixPresence } from './matrix-presence'
import { QuestionStream } from './question-stream'
import { RepeatRequest } from './repeat-request'
import { redactSdkTranscripts } from './sdk-log-redaction'
import { SpeechStatus } from './speech-status'
import { watchStudentPresence } from './student-presence'
import { type TelemetryRejectedError, TelemetryReporter } from './telemetry-reporter'
import { TurnTracker } from './turn-tracker'
import { TutorAgent } from './tutor-agent'
import { createTutorLlm } from './tutor-llm'
import { TutorTts } from './tutor-tts'

const logger = createLogger('AgentWorker')

const GREETING =
  'Olá! Eu sou o MoniBot, monitor de Fundamentos de Programação. Qual é a sua dúvida?'

/** Time to the LLM's first token before the SDK aborts and retries (its default is 10 s). */
const LLM_TIMEOUT_MS = 30_000

interface ProcessData extends Record<string, unknown> {
  vad: VAD
}

export default defineAgent<ProcessData>({
  prewarm: async (proc: JobProcess<ProcessData>) => {
    proc.userData.vad = await silero.VAD.load()
  },
  entry: async (ctx: JobContext<ProcessData>) => {
    // Here, not in `prewarm`: starting the job replaced the SDK's logger, and the session's
    // loggers are created from this one.
    redactSdkTranscripts()
    const { sessionId, callAccountUserId } = agentDispatchMetadataSchema.parse(
      JSON.parse(ctx.job.metadata || '{}')
    )
    const encryptedCall = callAccountUserId ? openEncryptedCall(ctx, { sessionId }) : undefined
    // Experimental flags are read once and stay fixed for the whole session.
    const session = await fetchSession(sessionId)
    if (session.status === 'ended') {
      logger.warn('Dispatched to an ended session; leaving', { sessionId })
      return
    }

    if (encryptedCall) await encryptedCall.connect()
    else await connectWithSharedPassword(ctx, sessionId)
    // The page is not in the LiveKit room (Element Call is): it follows the agent through the API.
    const publisher = new AgentStatePublisher((event) => sendAgentEvent(sessionId, event))
    const configReporter = new TelemetryReporter(
      (config: WorkerInferenceConfig) => sendInferenceConfig(sessionId, config),
      {
        onDropped: (_config, error) =>
          logger.error('Session configuration rejected; its turns may mix two configurations', {
            sessionId,
            status: error.status,
            error,
          }),
        onStillPending: (_config, error) =>
          logger.error('Session configuration not recorded yet', { sessionId, error }),
      }
    )
    configReporter.report(describeInference(session.llmModel, { env, hosted: hostedLlm }))
    const onUploadFailure = {
      onDropped: (_turn: unknown, error: TelemetryRejectedError) =>
        logger.error('Telemetry rejected by the API; turn dropped', {
          sessionId,
          status: error.status,
          error,
        }),
      onStillPending: (_turn: unknown, error: unknown) =>
        logger.error('Telemetry upload failed; turn kept in buffer', { sessionId, error }),
    }
    const reporter = new TelemetryReporter(sendInteractionLog, onUploadFailure)
    const discardReporter = new TelemetryReporter(sendDiscardedTurn, onUploadFailure)
    const tracker = new TurnTracker({
      sessionId,
      ragEnabled: session.ragEnabled,
      onValid: (log) => reporter.report(log),
      onDiscarded: (turn) => {
        logger.warn('Turn discarded', { sessionId, reason: turn.reason })
        discardReporter.report(turn)
      },
    })
    let sources: AgentSource[] = []
    let greeting: voice.SpeechHandle | undefined
    // Avatar condition: MoniBot's face is its video tile in the call.
    const mouth = session.avatarEnabled ? new MouthEnvelope() : undefined

    const { vad } = ctx.proc.userData
    const speechToText = new openai.STT({
      baseURL: `${env.SPEACHES_BASE_URL}/v1`,
      apiKey: 'local',
      model: env.WHISPER_MODEL,
      language: env.STT_LANGUAGE,
      // speaches serves Whisper on /v1/audio/transcriptions; utterances are cut by Silero VAD.
      useRealtime: false,
    })

    const agentSession = new voice.AgentSession({
      vad,
      stt: speechToText,
      llm: createTutorLlm(session.llmModel, { hosted: hostedLlm, ollamaUrl: env.OLLAMA_BASE_URL }),
      tts: new TutorTts({ baseURL: `${env.SPEACHES_BASE_URL}/v1`, model: env.TTS_MODEL }),
      // Locally, on a small GPU, llama3.1:8b runs mostly on the CPU, so a long prompt can take more
      // than the SDK's default 10 s to its first token; the abort and retry then add seconds to the
      // turn, and three in a row fail it.
      connOptions: { llmConnOptions: { timeoutMs: LLM_TIMEOUT_MS } },
      // Local: VAD end-of-turn and VAD-based interruptions (the adaptive detector is a hosted model).
      turnHandling: {
        turnDetection: 'vad',
        interruption: { mode: 'vad' },
        preemptiveGeneration: { enabled: PREEMPTIVE_GENERATION },
      },
    })

    /** Stops the answer being played or prepared, if any. */
    const stopAnswer = () => {
      try {
        agentSession.interrupt()
      } catch (error) {
        // The voice session closes along with the call when the API ends it.
        logger.debug('No voice session to interrupt', { sessionId, error })
      }
    }
    const repeatRequest = new RepeatRequest((text) =>
      agentSession.say(text, { addToChatCtx: false })
    )
    const showAnswerPlaying = () => {
      mouth?.startPlayback(Date.now())
      publisher.publish({ state: 'speaking', sources, agentResponse: repeatRequest.takeText() })
    }
    const answerPause = new AnswerPause({
      output: () => agentSession.output.audio,
      onPlaying: showAnswerPlaying,
    })
    const speechStatus = new SpeechStatus(publisher)
    const onQuestionLost = () => {
      if (!tracker.onQuestionLost()) return
      // An answer the student spoke over ends here, as it would for a question that was heard.
      stopAnswer()
      sources = []
      repeatRequest.ask()
    }
    let studentSpeaking = false
    const questions = new QuestionStream({
      vad,
      stt: speechToText,
      language: env.STT_LANGUAGE,
      onResumed: () => {
        tracker.onQuestionResumed()
        tutor.onQuestionResumed()
        // Only paused, the SDK would play the answer to half a question at the next silence.
        stopAnswer()
      },
      onPhase: (phase) => {
        // First: an answer that goes on after a noise is `speaking`, not `idle`.
        answerPause.onPhase(phase)
        studentSpeaking = phase === 'speaking'
        speechStatus.onPhase(phase)
        if (phase === 'speaking') repeatRequest.onStudentSpeaking()
        if (phase === 'lost') onQuestionLost()
      },
    })

    agentSession.on(voice.AgentSessionEventTypes.MetricsCollected, ({ metrics }) => {
      switch (metrics.type) {
        case 'stt_metrics':
          logger.debug('STT request finished', {
            durationMs: metrics.durationMs,
            audioDurationMs: metrics.audioDurationMs,
          })
          if (!questions.isDropping) tracker.onSttMetrics({ durationMs: metrics.durationMs })
          break
        case 'eou_metrics':
          tracker.onEou({ speechId: metrics.speechId })
          break
        case 'llm_metrics':
          tracker.onLlmMetrics({
            ttftMs: metrics.ttftMs,
            durationMs: metrics.durationMs,
            cancelled: metrics.cancelled,
            speechId: metrics.speechId,
          })
          break
        case 'tts_metrics':
          tracker.onTtsMetrics({ ttfbMs: metrics.ttfbMs, speechId: metrics.speechId })
          break
      }
    })

    agentSession.on(voice.AgentSessionEventTypes.UserStateChanged, ({ newState }) => {
      logger.debug('User state changed', { newState })
    })

    agentSession.on(voice.AgentSessionEventTypes.AgentStateChanged, ({ newState, createdAt }) => {
      if (newState === 'speaking') {
        if (!repeatRequest.isCurrent) {
          questions.release()
          tracker.onAgentSpeaking(createdAt)
        }
        if (!answerPause.isTranscriptPending) return showAnswerPlaying()
        // `AgentFalseInterruption` follows in the same tick, and may pause the answer again.
        queueMicrotask(() => {
          if (!answerPause.isHeld) showAnswerPlaying()
        })
        return
      }
      mouth?.stop()
      if (newState === 'listening' && publisher.state === 'speaking')
        publisher.publish({ state: 'idle' })
    })

    agentSession.on(voice.AgentSessionEventTypes.AgentFalseInterruption, ({ resumed }) => {
      if (resumed) answerPause.onResumed()
    })

    agentSession.on(voice.AgentSessionEventTypes.ConversationItemAdded, ({ item }) => {
      if (item.type !== 'message' || item.role !== 'assistant') return
      const agentResponse = item.textContent ?? ''
      // Speeches are reported before they are done, one at a time. A question spoken before the
      // greeting cancels it, and its report then comes with the turn of that question already open.
      const isGreeting = greeting?.done() === false
      if (isGreeting) greeting = undefined
      const turnId = isGreeting
        ? undefined
        : tracker.onAgentResponse(agentResponse, { interrupted: item.interrupted })
      // An interrupted answer is reported after the next question starts, whose status stays.
      const state = publisher.state === 'speaking' ? 'idle' : publisher.state
      publisher.publish({ state, turnId, agentResponse })
    })

    agentSession.on(
      voice.AgentSessionEventTypes.UserInputTranscribed,
      ({ isFinal, transcript }) => {
        if (isFinal) logger.debug('Final transcript received', { characters: transcript.length })
      }
    )

    agentSession.on(voice.AgentSessionEventTypes.Error, ({ error }) => {
      logger.error('Agent session error', { sessionId, error })
      const gaveUp =
        (error.type === 'llm_error' || error.type === 'tts_error') && !error.recoverable
      if (!gaveUp || !tracker.onAnswerFailed()) return
      questions.release()
      // The part generated before the failure must not play: its turn is closed.
      stopAnswer()
      publisher.publish({ state: 'idle' })
    })

    // A closed voice session must not leave the job in the room: the agent would stay visible in
    // the call (MatrixRTC membership kept alive by heartbeats) while no longer listening.
    agentSession.on(voice.AgentSessionEventTypes.Close, ({ reason }) => {
      logger.info('Agent session closed; ending the job', { sessionId, reason })
      ctx.shutdown(`agent session closed: ${reason}`)
    })

    ctx.addShutdownCallback(async () => {
      tracker.onSessionEnd()
      const reporters = [reporter, discardReporter, configReporter]
      await Promise.all(reporters.map((pendingReporter) => pendingReporter.flush()))
      const pending = reporters.reduce((total, { pending }) => total + pending, 0)
      if (pending > 0) logger.error('Telemetry still pending at shutdown', { sessionId, pending })
    })

    const tutor = new TutorAgent({
      session,
      publisher,
      tracker,
      questions,
      onSources: (next) => {
        sources = next
      },
      mouth,
    })
    await agentSession.start({
      agent: tutor,
      room: ctx.room,
      // A student's client reconnecting (network blip, Element Call re-joining) disconnects them
      // with CLIENT_INITIATED; the SDK default would close the session for good. Keep it open:
      // RoomIO relinks the same identity when it returns, and once only the agent is left
      // LiveKit closes the room, which ends the job.
      inputOptions: { closeOnDisconnect: false },
      // Unset, the LiveKit Cloud project's settings would decide whether students' audio and
      // transcripts are uploaded there.
      record: false,
    })
    // After `start`: linking the first student before RoomIO's own listener sees them would leave
    // it waiting for one, without ever publishing the agent's voice.
    watchStudentPresence(ctx.room, {
      // The SDK marks `_roomIO` as internal but offers no other way to reach it: a RoomIO created
      // here cannot start before the session does (1.9.3 throws).
      follow: (identity) => agentSession._roomIO?.setParticipant(identity),
      isSpeaking: () => studentSpeaking,
      onLeft: () => {
        logger.info('Student left the call', { sessionId })
        tracker.onStudentLeft()
        questions.release()
        answerPause.reset()
        stopAnswer()
        publisher.publish({ state: 'idle' })
      },
      onReturned: () => {
        logger.info('Student returned to the call', { sessionId })
        questions.reset()
        tracker.onStudentReturned()
      },
    })
    await encryptedCall?.listening()
    logger.info('MoniBot joined the room', {
      sessionId,
      room: ctx.room.name,
      ragEnabled: session.ragEnabled,
      avatarEnabled: session.avatarEnabled,
      llmModel: session.llmModel,
    })
    ctx.addShutdownCallback(startMatrixPresence(sessionId))
    if (mouth) {
      const stopAvatar = await publishAvatarVideo(ctx.room, {
        sessionId,
        state: () => publisher.state,
        mouth,
      })
      ctx.addShutdownCallback(stopAvatar)
    }
    if (encryptedCall)
      encryptedCall.awaitStudent(() => {
        // A greeting queued after an answer would be odd, and take that answer's place in the turn.
        if (!tutor.wasAsked) greeting = agentSession.say(GREETING)
      })
    else greeting = agentSession.say(GREETING)
  },
})

async function connectWithSharedPassword(ctx: JobContext, sessionId: string): Promise<void> {
  // Joining an encrypted call without its key would fail silently (no error, only silence).
  const { sharedKey } = await fetchE2eeKey(sessionId)
  if (!sharedKey) throw new Error(`Session ${sessionId} has no call key`)
  watchStudentAudioDecryption(ctx.room, { sessionId })
  encryptRoomData(ctx.room)
  await ctx.connect(sharedKeyE2eeOptions(sharedKey))
}

/**
 * Joins with the identity of the agent's MatrixRTC membership: chosen by the API or, in an encrypted
 * call, made here for this job. Malformed metadata falls back to the SDK default and fails loudly in
 * `entry`.
 */
async function acceptJob(request: JobRequest): Promise<void> {
  const { participantIdentity, callAccountUserId } = dispatchOf(request) ?? {}
  if (!callAccountUserId) return request.accept(AGENT_DISPLAY_NAME, participantIdentity ?? '')
  const { identity, attributes } = newCallIdentity(callAccountUserId)
  await request.accept(AGENT_DISPLAY_NAME, identity, '', attributes)
}

function dispatchOf({ job }: JobRequest): AgentDispatchMetadata | undefined {
  try {
    return agentDispatchMetadataSchema.safeParse(JSON.parse(job.metadata || '{}')).data
  } catch {
    return undefined
  }
}

cli.runApp(
  new ServerOptions({
    agent: fileURLToPath(import.meta.url),
    agentName: env.LIVEKIT_AGENT_NAME,
    requestFunc: acceptJob,
  })
)
