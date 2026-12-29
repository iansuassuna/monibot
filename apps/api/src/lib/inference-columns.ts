import { inferenceConfigSchema, type RecordedInference } from '@monibot/types'

/** Only v2 records them; what they were in older sessions is implied by the study's methodology. */
const V2_COLUMNS = [
  'configVersion',
  'vadModel',
  'sttMode',
  'sttAdapter',
  'sttConnection',
  'embeddingConnection',
  'llmAdapter',
  'llmConnection',
  'llmOpenRouterProvider',
  'ttsAdapter',
  'ttsConnection',
  'ttsVoice',
  'ttsSampleRateHz',
] as const

/** v1's columns first and with the same names, so that both versions are read side by side. */
export const INFERENCE_COLUMNS = [...inferenceConfigSchema.keyof().options, ...V2_COLUMNS] as const

type InferenceRow = Record<(typeof INFERENCE_COLUMNS)[number], string | number | boolean | null>

const EMPTY = Object.fromEntries(INFERENCE_COLUMNS.map((column) => [column, null])) as InferenceRow

/** What a session ran with, one value per column. Empty where nothing was recorded. */
export function inferenceColumns(recorded: RecordedInference | null): InferenceRow {
  if (!recorded) return EMPTY
  if (!('config' in recorded)) return { ...EMPTY, ...recorded, configVersion: 1 }
  const { config, ...run } = recorded
  const { vad, stt, retrieval, llm, tts } = config
  return {
    ...run,
    configVersion: config.schemaVersion,
    vadModel: vad.adapterId,
    sttModel: stt.model,
    sttLanguage: stt.language,
    sttMode: stt.mode,
    sttAdapter: stt.adapterId,
    sttConnection: stt.connectionRevisionId,
    embeddingModel: retrieval.embeddings.model,
    embeddingConnection: retrieval.embeddings.connectionRevisionId,
    retrievalTopK: retrieval.topK,
    retrievalMinScore: retrieval.minScore,
    temperature: llm.temperature,
    reasoningEffort: llm.reasoningEffort,
    llmAdapter: llm.adapterId,
    llmConnection: llm.connectionRevisionId,
    llmOpenRouterProvider: llm.provider ?? null,
    ttsModel: tts.model,
    ttsVoice: tts.voice,
    ttsSampleRateHz: tts.sampleRateHz ?? null,
    ttsAdapter: tts.adapterId,
    ttsConnection: tts.connectionRevisionId,
  }
}
