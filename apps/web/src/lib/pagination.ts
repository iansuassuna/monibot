export interface Page<T> {
  items: T[]
  /** 1-based, and never past the last page. */
  page: number
  pageCount: number
  /** 1-based position of the first item shown; 0 when there is none. */
  from: number
  to: number
}

/** Cuts one page out of a list, falling back to the last page when the list has shrunk. */
export function paginate<T>(list: T[], requestedPage: number, pageSize: number): Page<T> {
  const pageCount = Math.max(1, Math.ceil(list.length / pageSize))
  const page = Math.min(requestedPage, pageCount)
  const start = (page - 1) * pageSize
  const items = list.slice(start, start + pageSize)
  return { items, page, pageCount, from: items.length ? start + 1 : 0, to: start + items.length }
}

/** The footer line of a paginated table, such as "Exibindo 1–20 de 43 sessões". */
export function describeRange(
  { from, to }: Pick<Page<unknown>, 'from' | 'to'>,
  total: number,
  [singular, plural]: [singular: string, plural: string]
): string {
  if (total === 0) return `Exibindo 0 ${plural}`
  const range = from === to ? `${from}` : `${from}–${to}`
  return `Exibindo ${range} de ${total} ${total === 1 ? singular : plural}`
}
