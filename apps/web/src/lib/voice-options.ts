import type { Connection, ConnectionVoice } from '@monibot/types'
import type { Choice } from './choices'
import type { ModelFact } from './model-options'
import { describeLanguages, isPortuguese, languageInName } from './model-options'

export type VoiceChoice = Choice<ConnectionVoice>

const byName = new Intl.Collator('pt-BR', { numeric: true })

function onlyNamed(name: string): ConnectionVoice {
  const language = languageInName(name)
  return {
    id: name,
    name,
    description: null,
    gender: null,
    age: null,
    accent: null,
    languages: language ? [language] : null,
  }
}

/** The voices a model can speak with: its own, or the ones of the account. */
export function voicesFor(
  connection: Connection | undefined,
  model: string
): readonly ConnectionVoice[] {
  const own = connection?.models.find((option) => option.stage === 'tts' && option.model === model)
  return own?.voices?.map(onlyNamed) ?? connection?.voices ?? []
}

const speaksPortuguese = ({ option }: VoiceChoice) => option?.languages?.some(isPortuguese) ?? false

/** The ones made for Portuguese first, each group in alphabetical order. */
export const voiceChoices = (connection: Connection | undefined, model: string): VoiceChoice[] =>
  voicesFor(connection, model)
    .map((option) => ({ id: option.id, name: option.name, option }))
    .sort(
      (a, b) =>
        Number(speaksPortuguese(b)) - Number(speaksPortuguese(a)) || byName.compare(a.name, b.name)
    )

/** ElevenLabs' own words, in English. One that is not here is shown as it came. */
const WORDS: Record<string, string> = {
  female: 'feminina',
  male: 'masculina',
  neutral: 'neutra',
  'non-binary': 'não binária',
  young: 'jovem',
  middle_aged: 'meia-idade',
  'middle-aged': 'meia-idade',
  'middle aged': 'meia-idade',
  old: 'idosa',
  brazilian: 'brasileiro',
  portuguese: 'de Portugal',
  american: 'americano',
  british: 'britânico',
  australian: 'australiano',
}
const translated = (word: string | null) => word && (WORDS[word.toLowerCase()] ?? word)

/** Under the name in the list. */
export function voiceHint({ option }: VoiceChoice): string {
  if (!option) return 'A conexão não listou esta voz'
  const { gender, age, languages } = option
  const parts = [translated(gender), translated(age), languages && describeLanguages(languages)]
  return parts.filter(Boolean).join(' · ') || 'Sem detalhes'
}

/** What to compare before choosing. Empty when the service only gives the names. */
export function voiceFacts({
  gender,
  age,
  accent,
  languages,
  description,
}: ConnectionVoice): ModelFact[] {
  if (![gender, age, accent, languages, description].some(Boolean)) return []
  const fact = (label: string, value: string | null): ModelFact =>
    value
      ? { label, value, tone: 'normal' }
      : { label, value: 'O serviço não informa', tone: 'unknown' }
  return [
    fact('Feita para', languages && describeLanguages(languages)),
    fact('Sotaque', translated(accent)),
    fact('Gênero', translated(gender)),
    fact('Idade', translated(age)),
  ]
}
