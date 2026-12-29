import type { PipelineVersion } from '@monibot/types'
import { FORMER_ENVIRONMENT_LLM, INSTALLATION_SERVICES, LOCAL_LLM_PROVIDER } from '@monibot/types'

/** What a list and its details show of a pipeline. */
export type PipelineEntry = Pick<PipelineVersion, 'id' | 'name' | 'version' | 'config' | 'services'>

interface StageSummary {
  model: string
  /** Name of the connection, with its host when the name does not say it. */
  service: string
  /** What the stage receives leaves the installation. */
  isExternal: boolean
}

/** What people read of a configuration, the same for both of its versions. */
export interface PipelineSummary {
  llm: StageSummary & {
    temperature: number | null
    reasoningEffort: string | null
    /** On OpenRouter, the only one that may run the model. */
    provider: string | undefined
  }
  embeddings: StageSummary & { topK: number; minScore: number }
  stt: StageSummary & { language: string; isLive: boolean }
  tts: StageSummary & { voice: string }
  vad: string
}

/** Sorted lists and searches must find "Áudio" when "audio" is typed. */
const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

export const EFFORT_LABELS: Record<string, string> = {
  none: 'nenhum',
  minimal: 'mínimo',
  low: 'baixo',
  medium: 'médio',
  high: 'alto',
}

const SERVICE_LABELS: Record<string, string> = {
  [LOCAL_LLM_PROVIDER]: INSTALLATION_SERVICES.ollama.name,
  speaches: INSTALLATION_SERVICES.speaches.name,
  silero: 'Silero VAD',
}

/** The name of a service, or the host of an external provider as it is. */
export const serviceLabel = (service: string) => SERVICE_LABELS[service] ?? service

const isFormerLlm = (revisionId: string) => revisionId.startsWith(FORMER_ENVIRONMENT_LLM)

/** The name of a connection this installation does not have, or no longer. */
export const missingService = (revisionId: string) =>
  isFormerLlm(revisionId) ? 'Serviço do .env (não é mais usado)' : 'Conexão desconhecida'

export function summarize({ config, services }: Pick<PipelineEntry, 'config' | 'services'>) {
  if (config.schemaVersion === 2) {
    const stage = (selection: { model: string; connectionRevisionId: string }): StageSummary => {
      const service = services[selection.connectionRevisionId]
      if (!service) {
        const { model, connectionRevisionId: id } = selection
        return { model, service: missingService(id), isExternal: isFormerLlm(id) }
      }
      const isExternal = service.location === 'external'
      const { name, host } = service
      const label = isExternal && !name.includes(host) ? `${name} (${host})` : name
      return { model: selection.model, service: label, isExternal }
    }
    const { llm, retrieval, stt, tts, vad } = config
    return {
      llm: {
        ...stage(llm),
        temperature: llm.temperature,
        reasoningEffort: llm.reasoningEffort,
        provider: llm.provider,
      },
      embeddings: {
        ...stage(retrieval.embeddings),
        topK: retrieval.topK,
        minScore: retrieval.minScore,
      },
      stt: { ...stage(stt), language: stt.language, isLive: stt.mode === 'streaming' },
      tts: {
        ...stage(tts),
        voice: ttsLabel(
          tts.model,
          services[tts.connectionRevisionId]?.voiceNames?.[tts.voice] ?? tts.voice
        ),
      },
      vad: serviceLabel(vad.adapterId),
    } satisfies PipelineSummary
  }
  const speech = { service: serviceLabel(config.speechService), isExternal: false }
  return {
    llm: {
      model: config.llmModel,
      service: serviceLabel(config.llmProvider),
      isExternal: config.llmProvider !== LOCAL_LLM_PROVIDER,
      temperature: config.temperature,
      reasoningEffort: config.reasoningEffort,
      provider: undefined,
    },
    embeddings: {
      model: config.embeddingModel,
      service: INSTALLATION_SERVICES.ollama.name,
      isExternal: false,
      topK: config.retrievalTopK,
      minScore: config.retrievalMinScore,
    },
    stt: { ...speech, model: config.sttModel, language: config.sttLanguage, isLive: false },
    tts: { ...speech, model: config.ttsModel, voice: ttsLabel(config.ttsModel) },
    vad: serviceLabel(config.vadModel),
  } satisfies PipelineSummary
}

/** Where what the student says goes, from what the server resolved and not from the names. */
export function describeDestinations(
  { llm, stt, tts }: PipelineSummary,
  ragEnabled: boolean | undefined
): string {
  if (!llm.isExternal && !stt.isExternal && !tts.isExternal) {
    return 'Tudo roda nesta instalação, sem provedor externo.'
  }
  const material = ragEnabled ? 'os trechos do material' : 'os trechos do material (com RAG)'
  const llmService = llm.provider ? `${llm.service} e, de lá, para ${llm.provider}` : llm.service
  return [
    llm.isExternal &&
      (ragEnabled === false
        ? `O texto da conversa vai para ${llmService}.`
        : `O texto da conversa e ${material} vão para ${llmService}.`),
    stt.isExternal ? `O áudio do aluno vai para ${stt.service}.` : 'O áudio não sai da instalação.',
    tts.isExternal && `O texto das respostas vai para ${tts.service}.`,
  ]
    .filter(Boolean)
    .join(' ')
}

/** Whoever knows the program behind a service can still search for it. */
const programOf = (service: string) =>
  Object.values(INSTALLATION_SERVICES).find(({ name }) => name === service)?.program ?? ''

/** Whether a text has the whole search as typed, with "gpt 5" the same as "GPT-5". */
export function matchesPhrase(text: string, search: string): boolean {
  const spaced = (value: string) => normalize(value).replace(/[^\p{L}\p{N}]+/gu, ' ')
  return spaced(text).includes(spaced(search).trim())
}

/** Whether a text has every word of the search, in any order. */
export function matchesSearch(text: string, search: string): boolean {
  const searched = normalize(text)
  return normalize(search)
    .split(/\s+/)
    .every((word) => searched.includes(word))
}

/** Entries whose name, provider or models have every word of the search. */
export function filterPipelines<Entry extends PipelineEntry>(
  entries: readonly Entry[],
  search: string
): Entry[] {
  return entries.filter((entry) => {
    const { llm, embeddings, stt, tts } = summarize(entry)
    const texts = [
      entry.name,
      embeddings.model,
      ...[llm, stt, tts].flatMap(({ model, service }) => [model, service, programOf(service)]),
    ]
    return matchesSearch(texts.join(' '), search)
  })
}

const languageNames = new Intl.DisplayNames('pt-BR', { type: 'language' })

/** "pt" as "português"; a code that is not one stays as it is. */
export function languageLabel(code: string): string {
  try {
    const name = languageNames.of(code.replace('_', '-')) ?? code
    // Browsers disagree on the first letter.
    return name.charAt(0).toLowerCase() + name.slice(1)
  } catch {
    return code
  }
}

/** Voice and language, which Piper has in the model's name (`piper-pt_BR-faber-medium`). */
export function voiceOf(ttsModel: string): { voice: string; language: string } | undefined {
  const [, language, voice] = /piper-([a-z]{2}_[A-Z]{2})-([^-]+)/.exec(ttsModel) ?? []
  if (!language || !voice) return undefined
  return {
    voice: voice.charAt(0).toUpperCase() + voice.slice(1),
    language: languageLabel(language),
  }
}

/** A model's id without the organization that publishes it: the whole id goes in a tooltip. */
export const modelLabel = (id: string) => id.slice(id.lastIndexOf('/') + 1)

/** "Piper · Faber medium · pt-BR", or the id when the name does not say the voice. */
export function ttsLabel(ttsModel: string, chosenVoice?: string): string {
  const [, language, voice, quality] =
    /piper-([a-z]{2}_[A-Z]{2})-([^-]+)(?:-(.+))?$/.exec(ttsModel) ?? []
  if (!language || !voice) {
    return `${modelLabel(ttsModel)} · ${chosenVoice ? `voz ${chosenVoice}` : 'voz e idioma não informados'}`
  }
  const name = voice.charAt(0).toUpperCase() + voice.slice(1)
  return ['Piper', quality ? `${name} ${quality}` : name, language.replace('_', '-')].join(' · ')
}

/** Why no session can be created with this version now. */
export const UNAVAILABLE_REASONS: Record<
  Exclude<PipelineVersion['availability'], 'available'>,
  string
> = {
  model_missing: 'Falta instalar um modelo desta pipeline.',
  service_unavailable:
    'Um serviço deste servidor não respondeu: o de modelos (Ollama) ou o de voz (Speaches).',
  needs_attention: 'Uma conexão desta pipeline foi desativada ou perdeu a credencial.',
}
