import type { z } from 'zod'

/** The largest known catalog has about 1 MB. */
const MAX_ANSWER_BYTES = 5 * 1024 * 1024

/** A detail in an unknown shape is an unknown detail: it never costs the list. */
export const lenient = <T extends z.ZodType>(schema: T) => schema.nullish().catch(null)

/** The body, unless it is far longer than any answer expected here. */
export async function readBounded(response: Response): Promise<string> {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength
    // Leaving the loop cancels the rest of the answer.
    if (size > MAX_ANSWER_BYTES) throw new Error('The answer is too long')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}
