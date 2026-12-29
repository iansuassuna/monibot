import { matchesPhrase, matchesSearch } from './pipelines'

/** One row of a list to choose from, such as a model. */
export interface Choice<Option> {
  /** The name the service knows it by, which is what a pipeline records. */
  id: string
  name: string
  /** Undefined when the connection did not list it. */
  option: Option | undefined
}

export interface FoundChoices<Option> {
  listed: Choice<Option>[]
  unlisted: Choice<Option> | undefined
}

/**
 * What the search finds, and the choice outside the list that may be used as well: the one typed,
 * or, before anything is typed, the one in use. Not every service lists all it has.
 */
export function findChoices<Option>(
  choices: readonly Choice<Option>[],
  search: string,
  inUse: string
): FoundChoices<Option> {
  const typed = search.trim()
  const id = typed || inUse.trim()
  const isListed = choices.some((choice) => choice.id === id)
  const textOf = (choice: Choice<Option>) => `${choice.name} ${choice.id}`
  const found = choices.filter((choice) => matchesSearch(textOf(choice), typed))
  // Otherwise "gpt 5" would start with an older model that has a 5 in its date.
  const isAsTyped = (choice: Choice<Option>) => matchesPhrase(textOf(choice), typed)
  return {
    listed: found.toSorted((a, b) => Number(isAsTyped(b)) - Number(isAsTyped(a))),
    unlisted:
      id && !isListed ? { id, name: typed ? `Usar “${id}”` : id, option: undefined } : undefined,
  }
}
