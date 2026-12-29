import {
  type ConnectedStage,
  type Connection,
  changesSpeech,
  type ModelDetails,
  type ModelOption,
  type ModelProvider,
} from '@monibot/types'
import type { Choice } from './choices'
import { sttModesOfModel } from './pipeline-editor'
import { languageLabel } from './pipelines'

export type ModelChoice = Choice<ModelOption>

const byName = new Intl.Collator('pt-BR', { numeric: true })

/** What a connection offers for a stage, in alphabetical order. */
export function modelChoices(
  connection: Connection | undefined,
  stage: ConnectedStage
): ModelChoice[] {
  return (connection?.models ?? [])
    .filter((option) => option.stage === stage)
    .map((option) => ({ id: option.model, name: option.details?.name ?? option.model, option }))
    .sort((a, b) => byName.compare(a.name, b.name))
}

/** "131 mil", and "1,1 milhão" from a million on, where a rounded number would hide too much. */
const compactNumber = (maximumFractionDigits: number) =>
  new Intl.NumberFormat('pt-BR', {
    notation: 'compact',
    compactDisplay: 'long',
    maximumFractionDigits,
  })
const thousands = compactNumber(0)
const millions = compactNumber(1)
const dollars = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 3,
})
const hertz = new Intl.NumberFormat('pt-BR')
const day = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' })

const tokens = (count: number) =>
  `${(count < 1_000_000 ? thousands : millions).format(count)} tokens`

const REASONING: Record<NonNullable<ModelDetails['reasoning']>, string> = {
  never: 'Não raciocina',
  when_asked: 'Só se for pedido',
  optional: 'Pode raciocinar',
  by_default: 'Raciocina, se nada for pedido',
  always: 'Sempre raciocina',
}

/** How soon the text comes, which is what most tells one transcription from another. */
const timingOf = (option: ModelOption, adapterId: string): string => {
  const isLive = sttModesOfModel({ adapterId, model: option.model }, option).includes('streaming')
  return isLive ? 'Ao vivo, enquanto o aluno fala' : 'Depois que o aluno termina de falar'
}

export const isPortuguese = (code: string) => /^pt(?![a-z])/i.test(code)

/** Some services tell a voice's language only in its name: `pt-BR-Luana`, `flux-bruno-pt`. */
export function languageInName(name: string): string | undefined {
  // Kokoro's: the language, then the gender.
  if (/^p[fm]_/.test(name)) return 'pt-BR'
  const [found, region] = /(?:^|[-_])pt(?:[-_](br|pt))?(?=$|[-_:])/i.exec(name) ?? []
  if (!found) return undefined
  return region ? `pt-${region.toUpperCase()}` : 'pt'
}

/** Portuguese first, because it is the one a course here needs. */
export function describeLanguages(languages: readonly string[]): string {
  const [first, ...others] = [...languages].sort(
    (a, b) => Number(isPortuguese(b)) - Number(isPortuguese(a))
  )
  if (!first) return 'Nenhum'
  return others.length === 0
    ? languageLabel(first)
    : `${languageLabel(first)} e mais ${others.length}`
}

const NOTHING_TOLD = 'Sem detalhes'

/** Under the name in the list: what most tells the models of a stage apart. */
export function modelHint({ option }: ModelChoice, adapterId: string): string {
  if (!option) return 'A conexão não listou este modelo'
  if (option.stage === 'stt') return timingOf(option, adapterId)
  if (option.stage === 'tts') {
    const { voices, languages } = option
    if (!voices?.length) return languages ? describeLanguages(languages) : NOTHING_TOLD
    if (voices.length === 1) return `voz ${voices[0]}`
    const inPortuguese = voices.filter(languageInName).length
    return `${voices.length} vozes${inPortuguese ? `, ${inPortuguese} em português` : ''}`
  }
  const { contextTokens, pricePerMillionTokens: price } = option.details ?? {}
  const parts = [
    price && (price.input + price.output === 0 ? 'Grátis' : priceRange(price)),
    contextTokens && tokens(contextTokens),
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : NOTHING_TOLD
}

const priceRange = ({ input, output }: { input: number; output: number }) =>
  `${dollars.format(input)} / ${dollars.format(output)}`

export interface ModelFact {
  label: string
  value: string
  /** `unknown`: the service does not say, which is not the same as “no”. */
  tone: 'normal' | 'warning' | 'unknown'
}

const fact = (label: string, value: string | null | undefined, isWarning = false): ModelFact =>
  value
    ? { label, value, tone: isWarning ? 'warning' : 'normal' }
    : { label, value: 'O serviço não informa', tone: 'unknown' }

/** What to compare before choosing, in the order it matters in a call. */
export function modelFacts(option: ModelOption, adapterId: string): ModelFact[] {
  const { stage, languages, voices, sampleRateHz, details } = option
  const ending = details?.retiresOn
    ? [fact('Sai do ar em', day.format(new Date(details.retiresOn)), true)]
    : []
  if (stage === 'stt') {
    return [
      fact('Texto', timingOf(option, adapterId)),
      fact('Idiomas', languages && describeLanguages(languages)),
      ...ending,
    ]
  }
  if (stage === 'tts') {
    return [
      adapterId === 'elevenlabs'
        ? fact('Voz', 'Qualquer uma da conta')
        : fact('Voz', voices && namesOf([...voices].sort(portugueseFirst))),
      ...(languages ? [fact('Idiomas', describeLanguages(languages))] : []),
      ...(sampleRateHz && changesSpeech(sampleRateHz)
        ? [fact('Gravada a', `${hertz.format(sampleRateHz)} Hz, convertida na chamada`)]
        : []),
      ...ending,
    ]
  }
  if (!details) return []
  const { reasoning, contextTokens, pricePerMillionTokens: price, acceptsTemperature } = details
  return [
    fact(
      'Raciocínio',
      reasoning && REASONING[reasoning],
      reasoning === 'always' || reasoning === 'by_default'
    ),
    fact(
      'Temperatura',
      acceptsTemperature === null ? null : acceptsTemperature ? 'Aceita' : 'Não aceita'
    ),
    fact(
      'Contexto',
      contextTokens === null
        ? null
        : `Até ${tokens(contextTokens)}${adapterId === 'ollama' ? ', se o servidor permitir' : ''}`
    ),
    ...(adapterId === 'ollama'
      ? [fact('Preço', 'Nenhum: roda neste servidor')]
      : [
          fact('Preço para ler', price && `${dollars.format(price.input)} por milhão de tokens`),
          fact(
            'Preço para escrever',
            price && `${dollars.format(price.output)} por milhão de tokens`
          ),
        ]),
    ...ending,
  ]
}

/** "DeepInfra · fp8". The same company may be there twice, in two versions or two regions. */
export function providerLabel({ id, name, quantization }: ModelProvider): string {
  const [, ...variant] = id.split('/')
  return [...new Set([name, ...variant, ...(quantization ? [quantization] : [])])].join(' · ')
}

const SHOWN_NAMES = 3

const portugueseFirst = (a: string, b: string) =>
  Number(Boolean(languageInName(b))) - Number(Boolean(languageInName(a)))

/** "Ana, Bia, Caio e mais 4": some models have dozens. */
function namesOf(names: readonly string[]): string {
  const others = names.length - SHOWN_NAMES
  return others > 0
    ? `${names.slice(0, SHOWN_NAMES).join(', ')} e mais ${others}`
    : names.join(', ')
}

/** Who runs a model, in the details of the list. `undefined`: OpenRouter could not say. */
export function providersFact(providers: readonly ModelProvider[] | undefined): ModelFact {
  return fact('Quem roda', namesOf([...new Set(providers?.map(({ name }) => name))]))
}

/** Under the field: what changes with this choice, once OpenRouter has answered. */
export function providerHint(
  chosen: string | undefined,
  providers: readonly ModelProvider[],
  temperature: number | null
): { text: string; tone: 'muted' | 'warning' } | undefined {
  if (!chosen) return undefined
  const provider = providers.find(({ id }) => id === chosen)
  if (!provider) {
    return { text: 'A OpenRouter não lista mais esta opção para este modelo.', tone: 'warning' }
  }
  if (provider.acceptsTemperature === false && temperature !== null) {
    return {
      text: 'Não aceita temperatura, e recusaria as perguntas. Deixe-a vazia.',
      tone: 'warning',
    }
  }
  const { pricePerMillionTokens: price, contextTokens } = provider
  const parts = [price && priceRange(price), contextTokens && `até ${tokens(contextTokens)}`]
  const text = parts.filter(Boolean).join(' · ')
  return text ? { text, tone: 'muted' } : undefined
}
