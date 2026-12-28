import type {
  AgentSource,
  AgentState,
  KnowledgeCategory,
  KnowledgeDocumentStatus,
  LatencyMetric,
  StudentSpeechEvent,
  TutoringSessionStatus,
} from '@monibot/types'

export const CATEGORY_LABELS: Record<KnowledgeCategory, string> = {
  lecture_slides: 'Notas de aula',
  exercise_list: 'Lista de exercícios',
  past_exam: 'Prova anterior',
  code_reference: 'Código de referência',
}

export const DOCUMENT_STATUS_LABELS: Record<KnowledgeDocumentStatus, string> = {
  processing: 'Processando',
  indexed: 'Indexado',
  failed: 'Falhou',
}

export const SESSION_STATUS_LABELS: Record<TutoringSessionStatus, string> = {
  scheduled: 'Agendada',
  active: 'Em andamento',
  ended: 'Encerrada',
}

export const AGENT_STATE_LABELS: Record<AgentState, string> = {
  idle: 'Aguardando',
  listening: 'Ouvindo',
  understanding: 'Entendendo',
  searching_rag: 'Consultando o material',
  thinking: 'Pensando',
  speaking: 'Falando',
}

const INLINE_ACTIVITY_LABELS: Partial<Record<AgentState, string>> = {
  listening: 'Ouvindo você…',
  understanding: 'Entendendo sua pergunta…',
  searching_rag: 'Consultando o material…',
  thinking: 'Pensando na explicação…',
}

/**
 * The line under the conversation while something is going on. A MoniBot that left does nothing,
 * whatever he was last known to be doing.
 */
export const inlineActivityOf = ({
  state,
  agentPresent,
  studentSpeech,
}: {
  state: AgentState
  agentPresent: boolean
  studentSpeech: StudentSpeechEvent | null
}): string | undefined => {
  // The student's own words already say it.
  const isShown = studentSpeech && (state === 'listening' || state === 'understanding')
  return agentPresent && !isShown ? INLINE_ACTIVITY_LABELS[state] : undefined
}

export const METRIC_LABELS: Record<LatencyMetric, string> = {
  sttLatencyMs: 'STT',
  sttFirstPartialMs: 'STT (1ª palavra)',
  sttFinalizationMs: 'STT (texto final)',
  ragLatencyMs: 'RAG',
  llmTtftMs: 'LLM (TTFT)',
  llmTotalLatencyMs: 'LLM (total)',
  ttsLatencyMs: 'TTS',
  totalE2eLatencyMs: 'Total E2E',
}

/** Second line of a source, like "Notas de aula · p. 12", with only what is known. */
export function sourceDetail({ category, page }: Pick<AgentSource, 'category' | 'page'>) {
  const parts = [category && CATEGORY_LABELS[category], page && `p. ${page}`].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : undefined
}

export function conditionLabel(condition: { ragEnabled: boolean; avatarEnabled: boolean }) {
  return `${condition.ragEnabled ? 'Com RAG' : 'Sem RAG'} · ${condition.avatarEnabled ? 'Com avatar' : 'Só áudio'}`
}
