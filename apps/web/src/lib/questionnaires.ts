import type { TAM_ITEM_COUNT } from '@monibot/types'

/** The API refuses an evaluation with another number of answers. */
type TamItems = readonly string[] & { length: typeof TAM_ITEM_COUNT }

/** System Usability Scale, Brazilian Portuguese adaptation; order matters for scoring. */
export const SUS_ITEMS = [
  'Eu acho que gostaria de usar este sistema com frequência.',
  'Eu achei o sistema desnecessariamente complexo.',
  'Eu achei o sistema fácil de usar.',
  'Eu acho que precisaria de ajuda de uma pessoa com conhecimentos técnicos para usar o sistema.',
  'Eu acho que as várias funções do sistema estão muito bem integradas.',
  'Eu acho que o sistema apresenta muita inconsistência.',
  'Eu imagino que as pessoas aprenderão a usar este sistema rapidamente.',
  'Eu achei o sistema atrapalhado de usar.',
  'Eu me senti confiante ao usar o sistema.',
  'Eu precisei aprender várias coisas antes de conseguir usar o sistema.',
] as const

/** TAM — Perceived Usefulness, adapted to tutoring in Fundamentos de Programação. */
export const TAM_USEFULNESS_ITEMS = [
  'Usar o MoniBot me ajudaria a entender o conteúdo da disciplina mais rapidamente.',
  'Usar o MoniBot melhoraria meu desempenho na disciplina.',
  'Usar o MoniBot tornaria meus estudos mais eficazes.',
  'Eu considero o MoniBot útil para tirar dúvidas de programação.',
] as const satisfies TamItems

/** TAM — Perceived Ease of Use. */
export const TAM_EASE_OF_USE_ITEMS = [
  'Aprender a usar o MoniBot foi fácil para mim.',
  'Foi fácil fazer o MoniBot entender minhas dúvidas.',
  'Minha interação com o MoniBot foi clara e compreensível.',
  'Eu considero o MoniBot fácil de usar.',
] as const satisfies TamItems

export const AVATAR_NATURALNESS_ITEM = 'O avatar do MoniBot pareceu natural e ajudou na conversa.'

export const LIKERT_LABELS = [
  'Discordo totalmente',
  'Discordo',
  'Neutro',
  'Concordo',
  'Concordo totalmente',
] as const
