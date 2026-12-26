/** Text formats that the knowledge base accepts as a file. */
export const TEXT_FILE_EXTENSIONS = [
  '.txt',
  '.md',
  '.markdown',
  '.py',
  '.c',
  '.h',
  '.cpp',
  '.java',
  '.js',
  '.ts',
] as const

export type TextFileProblem = 'format' | 'empty' | 'encoding' | 'unreadable'

export type TextFileResult =
  | { ok: true; text: string; title: string }
  | { ok: false; reason: TextFileProblem }

/**
 * Reads a UTF-8 text file; `title` is its name without the extension. The format is checked here
 * because a dropped file does not go through the `accept` of the file input.
 */
export async function readTextFile(file: File): Promise<TextFileResult> {
  const name = file.name.toLowerCase()
  const extension = TEXT_FILE_EXTENSIONS.find((candidate) => name.endsWith(candidate))
  if (!extension) return { ok: false, reason: 'format' }

  let buffer: ArrayBuffer
  try {
    buffer = await file.arrayBuffer()
  } catch {
    return { ok: false, reason: 'unreadable' }
  }

  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    return { ok: false, reason: 'encoding' }
  }
  // UTF-16 can pass as UTF-8 full of NULs, which PostgreSQL does not store.
  if (text.includes('\0')) return { ok: false, reason: 'encoding' }
  if (text.trim() === '') return { ok: false, reason: 'empty' }
  return { ok: true, text, title: file.name.slice(0, -extension.length) }
}
