import type { PipelineConfig, PipelineVersion } from '@monibot/types'
import { LOCAL_LLM_PROVIDER } from '@monibot/types'

/** What a list and its details show of a pipeline. */
export interface PipelineEntry {
  id: string
  name: string
  version: number
  config: PipelineConfig
}

/** Sorted lists and searches must find "Áudio" when "audio" is typed. */
const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

const SERVICE_LABELS: Record<string, string> = {
  [LOCAL_LLM_PROVIDER]: 'Ollama',
  speaches: 'Speaches',
  silero: 'Silero VAD',
}

/** The name of a service, or the host of an external provider as it is. */
export const serviceLabel = (service: string) => SERVICE_LABELS[service] ?? service

export const isHostedLlm = (config: PipelineConfig) => config.llmProvider !== LOCAL_LLM_PROVIDER

/** Entries whose name, provider or models have every word of the search. */
export function filterPipelines<Entry extends PipelineEntry>(
  entries: readonly Entry[],
  search: string
): Entry[] {
  const words = normalize(search).split(/\s+/).filter(Boolean)
  return entries.filter(({ name, config }) => {
    const text = normalize(
      [
        name,
        config.llmModel,
        serviceLabel(config.llmProvider),
        config.embeddingModel,
        serviceLabel(config.speechService),
        config.sttModel,
        config.ttsModel,
      ].join(' ')
    )
    return words.every((word) => text.includes(word))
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
export function ttsLabel(ttsModel: string): string {
  const [, language, voice, quality] =
    /piper-([a-z]{2}_[A-Z]{2})-([^-]+)(?:-(.+))?$/.exec(ttsModel) ?? []
  if (!language || !voice) return `${modelLabel(ttsModel)} · voz e idioma não informados`
  const name = voice.charAt(0).toUpperCase() + voice.slice(1)
  return ['Piper', quality ? `${name} ${quality}` : name, language.replace('_', '-')].join(' · ')
}

/** Why no session can be created with this version now. */
export const UNAVAILABLE_REASONS: Record<
  Exclude<PipelineVersion['availability'], 'available'>,
  string
> = {
  model_missing: 'Falta instalar um modelo desta pipeline no Ollama.',
  service_unavailable: 'O Ollama não respondeu. Sem ele, nenhuma sessão pode ser criada.',
}
