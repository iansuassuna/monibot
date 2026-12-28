/** The words of a text, each with the space before it, so that they wrap as plain text does. */
export function wordsOf(text: string): string[] {
  return text.match(/\s*\S+/g) ?? []
}

/** The words of a speech, and whether each one is final: whole within `confirmedLength`. */
export function spokenWordsOf(text: string, confirmedLength = text.length) {
  let end = 0
  return wordsOf(text).map((word) => {
    end += word.length
    return { word, confirmed: end <= confirmedLength }
  })
}
