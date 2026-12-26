export interface AnswerSegment {
  text: string
  highlighted: boolean
}

/** The outer group keeps the separators in the result of `split`, at the odd positions. */
const SENTENCE_SEPARATOR = /((?<=[.!?])\s+|\n+)/

function normalize(sentence: string): string {
  return sentence.toLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * Marks the sentences and lines of `answer` that do not appear in `baseline`. Joining the
 * segments gives back `answer` exactly: the white space goes in segments of its own.
 */
export function diffAnswer(answer: string, baseline: string): AnswerSegment[] {
  const known = new Set(baseline.split(SENTENCE_SEPARATOR).map(normalize))
  const segments: AnswerSegment[] = []

  const push = (text: string, highlighted: boolean) => {
    if (text === '') return
    const last = segments.at(-1)
    if (last && !last.highlighted && !highlighted) last.text += text
    else segments.push({ text, highlighted })
  }

  for (const part of answer.split(SENTENCE_SEPARATOR)) {
    const sentence = part.trim()
    if (sentence === '' || known.has(normalize(sentence))) {
      push(part, false)
      continue
    }
    const start = part.indexOf(sentence)
    push(part.slice(0, start), false)
    push(sentence, true)
    push(part.slice(start + sentence.length), false)
  }
  return segments
}
