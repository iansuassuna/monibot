/** Output width of `nomic-embed-text-v2-moe` served by Ollama; must match `vector(N)` in `@monibot/db`. */
export const EMBEDDING_DIMENSIONS = 768

export const DEFAULT_COURSE = 'Fundamentos de Programação'
/** Study default; deployments override it with `OLLAMA_LLM_MODEL` or `LLM_MODEL` (the DB column default mirrors it). */
export const DEFAULT_LLM_MODEL = 'llama3.1:8b'

export const KNOWLEDGE_CATEGORIES = [
  'lecture_slides',
  'exercise_list',
  'past_exam',
  'code_reference',
] as const

export const KNOWLEDGE_DOCUMENT_STATUSES = ['processing', 'indexed', 'failed'] as const

/**
 * How students joined a session's call, recorded for the methodology. Every session is now an
 * `element_call`; `livekit_web` marks older ones, joined on a page of our own. Their data are not
 * directly comparable: there the avatar was drawn on the page, not sent as the agent's video.
 */
export const CALL_CLIENTS = ['livekit_web', 'element_call'] as const

export const TUTORING_SESSION_STATUSES = ['scheduled', 'active', 'ended'] as const

/**
 * States the agent reports, shown on the session page and driving its avatar. `understanding`: the
 * student stopped speaking and part of the question is not transcribed yet.
 */
export const AGENT_STATES = [
  'idle',
  'listening',
  'understanding',
  'searching_rag',
  'thinking',
  'speaking',
] as const

/** Name the agent shows in LiveKit and, as its Matrix display name, in Element Call. */
export const AGENT_DISPLAY_NAME = 'MoniBot'

/** Reports the worker sends so the API can tell the pages whether MoniBot is in the call. */
export const AGENT_PRESENCE_STATES = ['joined', 'heartbeat', 'left'] as const
/** How often the worker sends `heartbeat`; after missing three, MoniBot counts as gone. */
export const AGENT_PRESENCE_HEARTBEAT_MS = 10_000

/** How the answer of a turn ended, i.e. whether the student heard all of it. */
export const ANSWER_ENDINGS = [
  'complete',
  /** The student talked over it. */
  'interrupted',
  /** The student left the call while it was playing. */
  'student_left',
] as const

/** Why a voice turn is missing from `interaction_logs`. */
export const TURN_DISCARD_REASONS = [
  /** Only in rows from before 2026-12-24: the SDK lost the end of speech of split questions. */
  'end_of_speech_unknown',
  /** The agent started speaking before the student stopped, according to the two clocks. */
  'negative_latency',
  /** A measurement is missing, e.g. the answer was interrupted before any audio. */
  'incomplete_measurements',
  /** The student spoke again before the agent answered. */
  'superseded',
  /**
   * All or part of the question could not be transcribed. Without `agentResponse`, nothing was
   * heard of it, and the agent asked the student to repeat.
   */
  'transcription_failed',
  /** Retrieval failed, so the agent did not answer (RAG condition). */
  'retrieval_failed',
  /** The LLM or the TTS failed before any audio, so the agent did not answer. */
  'answer_failed',
  /** The student left before hearing any of the answer. */
  'student_left',
  /** The call ended before the agent answered. */
  'session_ended',
] as const

export const USER_ROLES = ['student', 'researcher'] as const

export const RETRIEVAL_DEFAULT_TOP_K = 4
export const RETRIEVAL_MAX_TOP_K = 20
/**
 * Cosine-similarity floor, calibrated for `nomic-embed-text-v2-moe` on Portuguese course text
 * (relevant passages ≈ 0.44–0.55, unrelated ≈ 0.15–0.29). Re-tune when the model or material changes.
 */
export const RETRIEVAL_DEFAULT_MIN_SCORE = 0.35
/**
 * Relevance labels shown with a source: *Alta* from the first, *Média* from the second, *Baixa*
 * below. Display only, from the same calibration as `RETRIEVAL_DEFAULT_MIN_SCORE`.
 */
export const SIMILARITY_HIGH_MIN_SCORE = 0.45
export const SIMILARITY_MODERATE_MIN_SCORE = RETRIEVAL_DEFAULT_MIN_SCORE

export const SUS_ITEM_COUNT = 10
/** Items of each TAM construct: usefulness and ease of use. */
export const TAM_ITEM_COUNT = 4
export const LIKERT_MIN = 1
export const LIKERT_MAX = 5

export const API_ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'SESSION_OUTDATED',
  'PIPELINE_UNAVAILABLE',
  'UPSTREAM_UNAVAILABLE',
  /** 409: the server has no key to seal credentials with. */
  'CONNECTIONS_DISABLED',
  'TOO_MANY_REQUESTS',
  'INTERNAL_ERROR',
] as const

/** The sample rate every voice is played at in a call. */
export const SPEECH_PLAYED_HZ = 24_000
